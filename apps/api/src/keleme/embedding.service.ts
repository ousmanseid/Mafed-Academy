import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SystemConfigService } from '../config/system-config.service.js';
import { KelemeCacheService } from './keleme-cache.service.js';

export interface EmbeddingVectorResult {
  vector: number[];
  provider: string;
  model: string;
  dimensions: number;
}

const HASH_DIMENSIONS = 256;

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'and', 'or', 'for', 'to', 'of', 'in', 'a', 'an',
  'as', 'by', 'with', 'be', 'are', 'was', 'were', 'it', 'this', 'that', 'from', 'if',
  'not', 'can', 'do', 'does', 'must', 'should', 'may', 'will', 'how', 'what', 'where',
]);

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly systemConfig?: SystemConfigService,
    @Optional() private readonly cache?: KelemeCacheService,
  ) {}

  private getSetting(key: string, fallback = ''): string {
    const val = this.config?.get<string | number | boolean>(key);
    const raw = val !== undefined && val !== null ? String(val) : process.env[key];
    return raw ? raw.trim() : fallback;
  }

  private isTestMode(): boolean {
    const nodeEnv = this.getSetting('NODE_ENV', 'development').toLowerCase();
    return nodeEnv === 'test' || Boolean(process.env.VITEST);
  }

  /**
   * Generate a deterministic semantic n-gram embedding (256 dims) as an offline/fallback vector.
   * Combines unigrams, word bigrams, and 3-char subword hashes with sublinear TF scaling.
   */
  generateDeterministicSemanticEmbedding(text: string, dimensions = HASH_DIMENSIONS): number[] {
    const vector = new Array<number>(dimensions).fill(0);
    const tokens = this.tokenize(text);
    if (tokens.length === 0) return vector;

    const addFeature = (feature: string, weight: number) => {
      const h1 = this.fnv1a(feature);
      const idx = h1 % dimensions;
      const sign = ((h1 >>> 31) & 1) === 0 ? 1 : -1;
      vector[idx] = (vector[idx] ?? 0) + sign * weight;
    };

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i]!;
      addFeature(`u:${tok}`, 1.0);
      if (i + 1 < tokens.length) {
        addFeature(`b:${tok}_${tokens[i + 1]}`, 1.35);
      }
      if (tok.length >= 5) {
        const stem = tok.slice(0, 5);
        addFeature(`s:${stem}`, 0.6);
      }
    }

    const norm = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0)) || 1;
    return vector.map((v) => Number((v / norm).toFixed(5)));
  }

  tokenize(text: string): string[] {
    return String(text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s/-]/gu, ' ')
      .split(/\s+/)
      .map((t) => t.replace(/^[-/]+|[-/]+$/g, ''))
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  }

  /**
   * Embed a batch of texts using the configured live AI provider when available, falling back
   * gracefully to local deterministic semantic embeddings if offline or unconfigured.
   */
  async embedTexts(
    texts: string[],
    opts: { allowLiveProvider?: boolean } = {},
  ): Promise<EmbeddingVectorResult[]> {
    if (texts.length === 0) return [];
    const allowLive = opts.allowLiveProvider !== false && !this.isTestMode();

    if (allowLive) {
      const liveResults = await this.tryEmbedViaConfiguredProvider(texts);
      if (liveResults && liveResults.length === texts.length) {
        return liveResults;
      }
    }

    return texts.map((txt) => ({
      vector: this.generateDeterministicSemanticEmbedding(txt),
      provider: 'lexical_hash_v2',
      model: 'mafed-semantic-hash-256',
      dimensions: HASH_DIMENSIONS,
    }));
  }

  async embedQuery(
    query: string,
    preferredProvider?: string,
    opts: { allowLiveProvider?: boolean } = {},
  ): Promise<EmbeddingVectorResult> {
    const clean = String(query || '').trim();
    const allowLive =
      opts.allowLiveProvider !== false &&
      !this.isTestMode() &&
      preferredProvider !== 'lexical_hash_v2';

    const cacheKey = `rag:qemb:${preferredProvider || 'auto'}:${clean.toLowerCase()}`;
    if (this.cache) {
      const cached = await this.cache.get<EmbeddingVectorResult>(cacheKey);
      if (cached) return cached;
    }

    const [res] = await this.embedTexts([clean], { allowLiveProvider: allowLive });
    const out = res ?? {
      vector: this.generateDeterministicSemanticEmbedding(clean),
      provider: 'lexical_hash_v2',
      model: 'mafed-semantic-hash-256',
      dimensions: HASH_DIMENSIONS,
    };

    if (this.cache && clean.length > 0) {
      await this.cache.set(cacheKey, out, 120_000);
    }
    return out;
  }

  private async tryEmbedViaConfiguredProvider(texts: string[]): Promise<EmbeddingVectorResult[] | null> {
    const apiKey = this.getSetting('KELEME_AI_API_KEY');
    let provider = this.getSetting('KELEME_AI_PROVIDER', 'local_ollama').toLowerCase();
    let localEndpoint = this.getSetting('KELEME_LOCAL_ENDPOINT', 'http://localhost:11434');
    let openaiBaseUrl = this.getSetting('KELEME_AI_BASE_URL', 'https://api.openai.com/v1');

    if (this.systemConfig) {
      const [enabled, storedProvider, storedEndpoint, storedBaseUrl] = await Promise.all([
        this.systemConfig.getBoolean('keleme.enabled', true),
        this.systemConfig.getString('keleme.provider', provider),
        this.systemConfig.getString('keleme.local_endpoint', localEndpoint),
        this.systemConfig.getString('keleme.openai_base_url', openaiBaseUrl),
      ]);
      if (!enabled) return null;
      provider = storedProvider.trim().toLowerCase();
      localEndpoint = storedEndpoint.trim();
      openaiBaseUrl = storedBaseUrl.trim();
    }

    if (provider === 'google_gemini' && apiKey) {
      return this.embedViaGemini(texts, apiKey);
    }
    if (provider === 'openai_compatible' && apiKey) {
      return this.embedViaOpenAi(texts, apiKey, openaiBaseUrl);
    }
    if (provider === 'local_ollama' && localEndpoint) {
      const embedModel = this.getSetting('KELEME_EMBEDDING_MODEL', 'nomic-embed-text');
      return this.embedViaOllama(texts, localEndpoint, embedModel);
    }
    return null;
  }

  private async embedViaGemini(texts: string[], apiKey: string): Promise<EmbeddingVectorResult[] | null> {
    const model = this.getSetting('KELEME_EMBEDDING_MODEL', 'text-embedding-004');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:batchEmbedContents`;

    try {
      const out: EmbeddingVectorResult[] = [];
      for (let i = 0; i < texts.length; i += 20) {
        const slice = texts.slice(i, i + 20);
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            requests: slice.map((txt) => ({
              model: `models/${model}`,
              content: { parts: [{ text: txt.slice(0, 4000) }] },
            })),
          }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
        const embs = data?.embeddings;
        if (!Array.isArray(embs) || embs.length !== slice.length) return null;
        for (const e of embs) {
          const vec = Array.isArray(e?.values) ? e.values : null;
          if (!vec || vec.length === 0) return null;
          out.push({
            vector: vec,
            provider: 'google_gemini',
            model,
            dimensions: vec.length,
          });
        }
      }
      return out;
    } catch (err: any) {
      this.logger.debug(`Gemini embedding skipped (${err?.message || err}); using lexical_hash_v2.`);
      return null;
    }
  }

  private async embedViaOpenAi(texts: string[], apiKey: string, baseUrl: string): Promise<EmbeddingVectorResult[] | null> {
    const model = this.getSetting('KELEME_EMBEDDING_MODEL', 'text-embedding-3-small');
    const base = baseUrl.replace(/\/$/, '');
    try {
      const res = await fetch(`${base}/embeddings`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          model,
          input: texts.map((t) => t.slice(0, 4000)),
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { data?: Array<{ embedding?: number[]; index?: number }> };
      const items = data?.data;
      if (!Array.isArray(items) || items.length !== texts.length) return null;
      const sorted = [...items].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      return sorted.map((item) => {
        const vec = item.embedding ?? [];
        return {
          vector: vec,
          provider: 'openai_compatible',
          model,
          dimensions: vec.length,
        };
      });
    } catch (err: any) {
      this.logger.debug(`OpenAI-compatible embedding skipped (${err?.message || err}); using lexical_hash_v2.`);
      return null;
    }
  }

  private async embedViaOllama(texts: string[], endpoint: string, model: string): Promise<EmbeddingVectorResult[] | null> {
    const base = endpoint.replace(/\/$/, '');
    try {
      const out: EmbeddingVectorResult[] = [];
      for (const txt of texts) {
        const res = await fetch(`${base}/api/embeddings`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(4000),
          body: JSON.stringify({ model, prompt: txt.slice(0, 4000) }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { embedding?: number[] };
        if (!Array.isArray(data?.embedding) || data.embedding.length === 0) return null;
        out.push({
          vector: data.embedding,
          provider: 'local_ollama',
          model,
          dimensions: data.embedding.length,
        });
      }
      return out;
    } catch {
      return null;
    }
  }

  private fnv1a(input: string): number {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
}
