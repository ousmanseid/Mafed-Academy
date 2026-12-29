import { Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RagRetrievalResult } from './rag-retriever.service.js';
import { KelemeCallerContext } from './keleme-rbac.guard.js';
import { SystemConfigService } from '../config/system-config.service.js';
import { PROMOTION_POLICY_TEXT } from './mafed-knowledge-pack.js';

export type KelemeProviderType = 'local_ollama' | 'google_gemini' | 'openai_compatible';

export interface AuthorizedApiSource {
  documentId: string;
  documentTitle: string;
  sourceOffice: string;
  chunkIndex?: number;
  relevanceScore?: number;
  kind?: 'knowledge_document' | 'authorized_api' | 'navigation';
}

export interface AuthorizedApiContextSummary {
  hasData: boolean;
  contextText: string;
  sources: AuthorizedApiSource[];
  deniedApis?: string[];
}

export interface KelemeHistoryTurn {
  sender: 'user' | 'keleme';
  content: string;
}

export interface LlmGenerationRequest {
  prompt: string;
  ragResult: RagRetrievalResult;
  callerContext: KelemeCallerContext;
  authorizedApiContext?: AuthorizedApiContextSummary;
  navigationContext?: string;
  conversationHistory?: KelemeHistoryTurn[];
  enforceLiveProvider?: boolean;
}

export interface LlmGenerationResponse {
  answerText: string;
  isEscalatedToOffice: boolean;
  escalationOffice?: string;
  escalationNotice?: string;
  citedDocumentIds: string[];
  citedSources?: AuthorizedApiSource[];
  confidenceScore: number;
  providerMode:
    | KelemeProviderType
    | 'conversational_general'
    | 'hybrid_rag_tools'
    | 'grounded_smis_fallback'
    | 'extractive_rag'
    | 'err13_escalation';
  providerName?: string;
  modelName?: string;
  latencyMs?: number;
}

export interface KelemeEffectiveConfig {
  enabled: boolean;
  provider: KelemeProviderType;
  model: string;
  localEndpoint: string;
  openaiBaseUrl: string;
  retentionDays: number;
  apiKeyConfigured: boolean;
  configured: boolean;
  missingRequirements: string[];
  requiredEnvVars: string[];
  warnings: string[];
}

export interface KelemeProviderProbeResult {
  healthy: boolean;
  configured: boolean;
  enabled: boolean;
  status: 'CONNECTED' | 'UNCONFIGURED' | 'UNREACHABLE' | 'DISABLED' | 'ERROR';
  provider: KelemeProviderType;
  model: string;
  endpoint: string;
  latencyMs: number;
  detail: string;
  missingEnvVars: string[];
  availableModels?: string[];
}

export class KelemeProviderUnavailableException extends ServiceUnavailableException {
  constructor(
    public readonly kelemeErrorCode:
      | 'KELEME_DISABLED'
      | 'KELEME_PROVIDER_NOT_CONFIGURED'
      | 'KELEME_PROVIDER_UNAVAILABLE',
    public readonly provider: string,
    public readonly model: string,
    public readonly missingEnvVars: string[],
    message: string,
  ) {
    super({
      code: kelemeErrorCode,
      provider,
      model,
      missingEnvVars,
      message,
    });
  }
}

@Injectable()
export class LlmAdapterService {
  private readonly logger = new Logger(LlmAdapterService.name);

  // ERR-13 escalation targets are office names only. Contact details must come from CMS/config.
  private readonly officeEscalationMap: Record<string, string> = {
    admissions: 'Registrar & Admissions Office',
    finance: 'Finance & Bursar Office',
    academics: 'Academic Dean & Department Heads',
    hr: 'Human Resources Office',
    it: 'IT Support Desk',
    general: 'MAFED Academy Administration Office',
  };

  constructor(
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly systemConfig?: SystemConfigService,
  ) {}

  private getEnvSetting(key: string, fallback = ''): string {
    // The validated env (env.config.ts) yields typed values, e.g. KELEME_AI_ENABLED is a boolean,
    // so normalise to a string before trimming.
    // An empty value (e.g. `KELEME_AI_BASE_URL=` in .env) means "not set": use the default,
    // otherwise openai_compatible would call "/chat/completions" with no host.
    const raw: unknown = this.config?.get<unknown>(key) ?? process.env[key];
    const value = raw === undefined || raw === null ? '' : String(raw).trim();
    return value || fallback;
  }

  private normalizeProvider(raw: string): KelemeProviderType {
    const clean = raw.trim().toLowerCase();
    if (clean === 'google_gemini' || clean === 'gemini') return 'google_gemini';
    if (clean === 'openai_compatible' || clean === 'openai') return 'openai_compatible';
    return 'local_ollama';
  }

  private isTestMode(): boolean {
    return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  }

  async getEffectiveConfig(): Promise<KelemeEffectiveConfig> {
    const envEnabled = this.getEnvSetting('KELEME_AI_ENABLED', 'true').toLowerCase() !== 'false';
    const envProvider = this.getEnvSetting('KELEME_AI_PROVIDER', 'local_ollama');
    const envLocalEndpoint = this.getEnvSetting('KELEME_LOCAL_ENDPOINT', 'http://localhost:11434');
    const envOpenAiBaseUrl = this.getEnvSetting('KELEME_AI_BASE_URL', 'https://api.openai.com/v1');
    // Asked for together, so the settings that are not cached are read with one query.
    const [enabled, rawProvider, storedModel, storedLocalEndpoint, storedOpenAiBaseUrl, retentionDaysRaw] = this.systemConfig
      ? await Promise.all([
          this.systemConfig.getBoolean('keleme.enabled', envEnabled),
          this.systemConfig.getString('keleme.provider', envProvider),
          this.systemConfig.getString('keleme.model', ''),
          this.systemConfig.getString('keleme.local_endpoint', envLocalEndpoint),
          this.systemConfig.getString('keleme.openai_base_url', envOpenAiBaseUrl),
          this.systemConfig.getNumber('keleme.retention_days', 90),
        ])
      : [envEnabled, envProvider, '', envLocalEndpoint, envOpenAiBaseUrl, 90];
    const provider = this.normalizeProvider(rawProvider);

    const envModelSetting = this.getEnvSetting('KELEME_AI_MODEL');
    const fallbackModel =
      provider === 'google_gemini'
        ? (envModelSetting && !/^llama/i.test(envModelSetting) ? envModelSetting : '') ||
          this.getEnvSetting('KELEME_GEMINI_MODEL', 'gemini-2.5-flash')
        : provider === 'openai_compatible'
          ? (envModelSetting && !/^(gemini-|llama)/i.test(envModelSetting) ? envModelSetting : '') || 'gpt-4o-mini'
          : this.getEnvSetting('KELEME_OLLAMA_MODEL') ||
            (envModelSetting && !/^(gemini-|gpt-)/i.test(envModelSetting) ? envModelSetting : 'llama3.2');

    const trimmedRawModel = (storedModel || fallbackModel).trim();
    const model =
      provider === 'local_ollama' && /^(gemini-|gpt-)/i.test(trimmedRawModel)
        ? this.getEnvSetting('KELEME_OLLAMA_MODEL', 'llama3.2')
        : provider === 'google_gemini' && /^llama/i.test(trimmedRawModel)
          ? this.getEnvSetting('KELEME_GEMINI_MODEL', 'gemini-2.5-flash')
          : trimmedRawModel;

    const localEndpoint = this.systemConfig ? storedLocalEndpoint.trim() || envLocalEndpoint : envLocalEndpoint;
    const openaiBaseUrl = this.systemConfig ? storedOpenAiBaseUrl.trim() || envOpenAiBaseUrl : envOpenAiBaseUrl;

    const retentionDays =
      Number.isFinite(retentionDaysRaw) && retentionDaysRaw >= 1 && retentionDaysRaw <= 3650
        ? Math.floor(retentionDaysRaw)
        : 90;

    const apiKey = this.getEnvSetting('KELEME_AI_API_KEY');
    const apiKeyConfigured = apiKey.length > 0;

    const missingRequirements: string[] = [];
    const warnings: string[] = [];
    let requiredEnvVars: string[] = ['KELEME_AI_ENABLED', 'KELEME_AI_PROVIDER', 'KELEME_AI_MODEL'];

    if (!enabled) {
      missingRequirements.push('Keleme AI is disabled (KELEME_AI_ENABLED=false / keleme.enabled=false).');
    }

    if (provider === 'google_gemini') {
      requiredEnvVars = ['KELEME_AI_ENABLED', 'KELEME_AI_PROVIDER', 'KELEME_AI_MODEL', 'KELEME_AI_API_KEY'];
      if (!apiKeyConfigured) {
        missingRequirements.push('Missing KELEME_AI_API_KEY environment variable for google_gemini provider.');
      }
    } else if (provider === 'openai_compatible') {
      requiredEnvVars = ['KELEME_AI_ENABLED', 'KELEME_AI_PROVIDER', 'KELEME_AI_MODEL', 'KELEME_AI_API_KEY', 'KELEME_AI_BASE_URL'];
      if (!apiKeyConfigured) {
        missingRequirements.push('Missing KELEME_AI_API_KEY environment variable for openai_compatible provider.');
      }
    } else {
      requiredEnvVars = ['KELEME_AI_ENABLED', 'KELEME_AI_PROVIDER', 'KELEME_AI_MODEL', 'KELEME_LOCAL_ENDPOINT'];
      if (!localEndpoint) {
        missingRequirements.push('Missing KELEME_LOCAL_ENDPOINT URL for local_ollama provider.');
      }
      if (/^gemini-/i.test(model)) {
        warnings.push(
          `KELEME_AI_PROVIDER is set to 'local_ollama', but KELEME_AI_MODEL is '${model}' (a Google Gemini model). Switch provider to 'google_gemini' with KELEME_AI_API_KEY or set an installed Ollama model (e.g. 'llama3.2').`,
        );
      }
    }

    const configured =
      enabled &&
      (provider === 'google_gemini'
        ? apiKeyConfigured
        : provider === 'openai_compatible'
          ? apiKeyConfigured && Boolean(openaiBaseUrl)
          : Boolean(localEndpoint));

    return {
      enabled,
      provider,
      model,
      localEndpoint,
      openaiBaseUrl,
      retentionDays,
      apiKeyConfigured,
      configured,
      missingRequirements,
      requiredEnvVars,
      warnings,
    };
  }

  async probeProviderHealth(timeoutMs = 2500, known?: KelemeEffectiveConfig): Promise<KelemeProviderProbeResult> {
    const cfg = known ?? (await this.getEffectiveConfig());
    const start = Date.now();

    if (!cfg.enabled) {
      return {
        healthy: false,
        configured: false,
        enabled: false,
        status: 'DISABLED',
        provider: cfg.provider,
        model: cfg.model,
        endpoint: cfg.provider === 'local_ollama' ? cfg.localEndpoint : cfg.openaiBaseUrl,
        latencyMs: Date.now() - start,
        detail: 'Keleme AI assistant is currently disabled by system configuration.',
        missingEnvVars: ['KELEME_AI_ENABLED'],
      };
    }

    if (cfg.provider === 'google_gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}`;
      if (!cfg.apiKeyConfigured) {
        return {
          healthy: false,
          configured: false,
          enabled: true,
          status: 'UNCONFIGURED',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: 'https://generativelanguage.googleapis.com/v1beta',
          latencyMs: Date.now() - start,
          detail: 'Google Gemini API key is not configured. Set KELEME_AI_API_KEY in the API environment.',
          missingEnvVars: ['KELEME_AI_API_KEY'],
        };
      }
      try {
        const res = await fetch(endpoint, {
          method: 'GET',
          headers: { 'x-goog-api-key': this.getEnvSetting('KELEME_AI_API_KEY') },
          signal: AbortSignal.timeout(timeoutMs),
        });
        const latencyMs = Date.now() - start;
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          return {
            healthy: false,
            configured: true,
            enabled: true,
            status: 'ERROR',
            provider: cfg.provider,
            model: cfg.model,
            endpoint: 'https://generativelanguage.googleapis.com/v1beta',
            latencyMs,
            detail: `Google Gemini model probe returned HTTP ${res.status}${text ? `: ${text.slice(0, 180)}` : ''}.`,
            missingEnvVars: res.status === 401 || res.status === 403 ? ['KELEME_AI_API_KEY'] : [],
          };
        }
        return {
          healthy: true,
          configured: true,
          enabled: true,
          status: 'CONNECTED',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: 'https://generativelanguage.googleapis.com/v1beta',
          latencyMs,
          detail: `Connected to Google Gemini model ${cfg.model}.`,
          missingEnvVars: [],
        };
      } catch (err: any) {
        return {
          healthy: false,
          configured: true,
          enabled: true,
          status: 'UNREACHABLE',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: 'https://generativelanguage.googleapis.com/v1beta',
          latencyMs: Date.now() - start,
          detail: `Unable to reach Google Gemini API: ${err?.message || 'network timeout'}.`,
          missingEnvVars: [],
        };
      }
    }

    if (cfg.provider === 'openai_compatible') {
      const base = cfg.openaiBaseUrl.replace(/\/$/, '');
      if (!cfg.apiKeyConfigured) {
        return {
          healthy: false,
          configured: false,
          enabled: true,
          status: 'UNCONFIGURED',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: base,
          latencyMs: Date.now() - start,
          detail: 'OpenAI-compatible API key is missing. Set KELEME_AI_API_KEY in the API environment.',
          missingEnvVars: ['KELEME_AI_API_KEY'],
        };
      }
      try {
        const res = await fetch(`${base}/models`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${this.getEnvSetting('KELEME_AI_API_KEY')}` },
          signal: AbortSignal.timeout(timeoutMs),
        });
        const latencyMs = Date.now() - start;
        if (!res.ok) {
          return {
            healthy: false,
            configured: true,
            enabled: true,
            status: 'ERROR',
            provider: cfg.provider,
            model: cfg.model,
            endpoint: base,
            latencyMs,
            detail: `OpenAI-compatible endpoint returned HTTP ${res.status}.`,
            missingEnvVars: res.status === 401 || res.status === 403 ? ['KELEME_AI_API_KEY'] : [],
          };
        }
        return {
          healthy: true,
          configured: true,
          enabled: true,
          status: 'CONNECTED',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: base,
          latencyMs,
          detail: `Connected to OpenAI-compatible endpoint using model ${cfg.model}.`,
          missingEnvVars: [],
        };
      } catch (err: any) {
        return {
          healthy: false,
          configured: true,
          enabled: true,
          status: 'UNREACHABLE',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: base,
          latencyMs: Date.now() - start,
          detail: `OpenAI-compatible endpoint unreachable: ${err?.message || 'connection failed'}.`,
          missingEnvVars: [],
        };
      }
    }

    // local_ollama probe
    const base = cfg.localEndpoint.replace(/\/$/, '');
    try {
      const res = await fetch(`${base}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        return {
          healthy: false,
          configured: true,
          enabled: true,
          status: 'ERROR',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: base,
          latencyMs,
          detail: `Local Ollama server at ${base} responded with HTTP ${res.status}.`,
          missingEnvVars: [],
        };
      }
      const data = (await res.json().catch(() => ({}))) as { models?: Array<{ name?: string }> };
      const availableModels = Array.isArray(data.models)
        ? data.models.map((m) => String(m.name || '')).filter(Boolean)
        : [];
      const modelFound = availableModels.some(
        (m) => m === cfg.model || m.startsWith(`${cfg.model}:`),
      );
      if (!modelFound) {
        return {
          healthy: false,
          configured: false,
          enabled: true,
          status: 'ERROR',
          provider: cfg.provider,
          model: cfg.model,
          endpoint: base,
          latencyMs,
          availableModels,
          detail: `Ollama is running at ${base}, but model '${cfg.model}' is not pulled (available: ${availableModels.join(', ') || 'none'}). Update KELEME_AI_MODEL or switch KELEME_AI_PROVIDER=google_gemini with KELEME_AI_API_KEY.`,
          missingEnvVars: ['KELEME_AI_MODEL'],
        };
      }
      return {
        healthy: true,
        configured: true,
        enabled: true,
        status: 'CONNECTED',
        provider: cfg.provider,
        model: cfg.model,
        endpoint: base,
        latencyMs,
        availableModels,
        detail: `Connected to local Ollama server at ${base} with model '${cfg.model}'.`,
        missingEnvVars: [],
      };
    } catch (err: any) {
      return {
        healthy: false,
        configured: false,
        enabled: true,
        status: 'UNREACHABLE',
        provider: cfg.provider,
        model: cfg.model,
        endpoint: base,
        latencyMs: Date.now() - start,
        detail: `Local Ollama daemon is unreachable at ${base} (${err?.message || 'connection refused'}). Start Ollama with model '${cfg.model}' or configure KELEME_AI_PROVIDER=google_gemini with KELEME_AI_API_KEY.`,
        missingEnvVars: ['KELEME_AI_PROVIDER', 'KELEME_AI_API_KEY', 'KELEME_LOCAL_ENDPOINT'],
      };
    }
  }

  /**
   * Generate authoritative grounded response or escalate under ERR-13 (INT-11).
   * In live mode, never falls back to simulated AI output when the configured AI provider is missing/unavailable.
   */
  async generateResponse(request: LlmGenerationRequest): Promise<LlmGenerationResponse> {
    const {
      prompt,
      ragResult,
      callerContext,
      authorizedApiContext,
      navigationContext,
      conversationHistory,
      enforceLiveProvider,
    } = request;

    const liveMode = Boolean(enforceLiveProvider) || !this.isTestMode();
    const cfg = await this.getEffectiveConfig();

    if (liveMode && !cfg.enabled) {
      throw new KelemeProviderUnavailableException(
        'KELEME_DISABLED',
        cfg.provider,
        cfg.model,
        ['KELEME_AI_ENABLED'],
        'Keleme AI assistant is currently disabled. Enable `KELEME_AI_ENABLED=true` (or `keleme.enabled=true` in Super Admin configuration) to resume.',
      );
    }

    if (liveMode && !cfg.configured) {
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_NOT_CONFIGURED',
        cfg.provider,
        cfg.model,
        cfg.missingRequirements.length > 0 ? cfg.requiredEnvVars : ['KELEME_AI_API_KEY'],
        `Keleme AI provider '${cfg.provider}' is not configured (${cfg.missingRequirements.join(' ') || 'missing credentials'}). Missing/required environment variables: ${cfg.requiredEnvVars.join(', ')}.`,
      );
    }

    const hasDocs = Boolean(ragResult?.hasGroundedContext && ragResult.retrievedChunks?.length > 0);
    const hasApiData = Boolean(authorizedApiContext?.hasData && authorizedApiContext.contextText.trim());
    const hasNav = Boolean(navigationContext && navigationContext.trim().length > 0);

    // 1. If ungrounded in approved docs AND no authorized API/navigation context -> ERR-13 Office Escalation
    if (!hasDocs && !hasApiData && !hasNav) {
      this.logger.warn(`Query ungrounded in approved sources: "${prompt.slice(0, 120)}" -> ERR-13 Office Escalation`);
      return this.buildEscalationResponse(prompt);
    }

    const docChunks = ragResult?.retrievedChunks ?? [];
    const docSources: AuthorizedApiSource[] = docChunks.map((c) => ({
      documentId: c.documentId,
      documentTitle: c.documentTitle,
      sourceOffice: c.sourceOffice,
      chunkIndex: c.chunkIndex,
      relevanceScore: c.relevanceScore,
      kind: 'knowledge_document',
    }));
    const apiSources: AuthorizedApiSource[] = authorizedApiContext?.sources ?? [];
    const combinedSources = [...docSources, ...apiSources];
    const citedDocumentIds = Array.from(new Set(docChunks.map((c) => c.documentId)));
    const citationStrings = [
      ...docChunks.map((c) => `[Source: ${c.documentTitle} (${c.sourceOffice})]`),
      ...apiSources.map((s) => `[API: ${s.documentTitle} (${s.sourceOffice})]`),
    ];
    const primaryConfidence =
      docChunks[0]?.relevanceScore ?? (hasApiData ? 0.92 : hasNav ? 0.8 : 0.0);

    const systemPrompt = this.buildSystemPrompt(callerContext);
    const userPrompt = this.buildGroundedUserPrompt({
      prompt,
      ragText: ragResult?.assembledContextText || '',
      apiText: authorizedApiContext?.contextText || '',
      navigationText: navigationContext || '',
      history: conversationHistory,
    });

    // 2. Call real configured LLM provider in live mode (or in unit tests when explicitly testing live HTTP)
    if (liveMode) {
      const start = Date.now();
      let generated: string;
      if (cfg.provider === 'google_gemini') {
        generated = await this.callGemini(systemPrompt, userPrompt, cfg);
      } else if (cfg.provider === 'openai_compatible') {
        generated = await this.callOpenAiCompatible(systemPrompt, userPrompt, cfg);
      } else {
        generated = await this.callLocalOllama(systemPrompt, userPrompt, cfg);
      }
      const latencyMs = Date.now() - start;
      const cleanAnswer = generated.trim();
      const answerWithSources =
        citationStrings.length > 0 && !/\*?Sources:\*?/i.test(cleanAnswer)
          ? `${cleanAnswer}\n\n*Sources:* ${citationStrings.join('; ')}`
          : cleanAnswer;

      return {
        answerText: answerWithSources,
        isEscalatedToOffice: false,
        citedDocumentIds,
        citedSources: combinedSources,
        confidenceScore: primaryConfidence,
        providerMode: cfg.provider,
        providerName: cfg.provider,
        modelName: cfg.model,
        latencyMs,
      };
    }

    // 3. Test-only deterministic synthesis when NODE_ENV=test / VITEST unit tests omit HTTP mocks
    const parts: string[] = [];
    if (hasDocs) {
      parts.push('According to official MAFED Academy guidelines:');
      for (const chunk of docChunks) {
        parts.push(`• ${chunk.contentText}`);
      }
    }
    if (hasApiData && authorizedApiContext) {
      parts.push(hasDocs ? '\nAuthorized Account Context:' : 'From your authorized MAFED SMIS records:');
      parts.push(authorizedApiContext.contextText.trim());
    }
    if (hasNav && navigationContext) {
      parts.push(`\nPermitted Navigation:\n${navigationContext.trim()}`);
    }
    if (citationStrings.length > 0) {
      parts.push(`\n*Sources:* ${citationStrings.join('; ')}`);
    }

    return {
      answerText: parts.join('\n').trim(),
      isEscalatedToOffice: false,
      citedDocumentIds,
      citedSources: combinedSources,
      confidenceScore: primaryConfidence,
      providerMode: 'extractive_rag',
      providerName: cfg.provider,
      modelName: cfg.model,
      latencyMs: 1,
    };
  }

  private buildSystemPrompt(callerContext: KelemeCallerContext): string {
    const activeRoles = callerContext.roles?.length ? callerContext.roles.join(', ') : callerContext.actorCode;
    return [
      `You are Keleme, a helpful, intelligent, natural AI assistant for Mafed Academy (Bole Bulbula Campus, Addis Ababa, Ethiopia; email: mafedacademyteam@gmail.com).`,
      `Caller session context: primary=${callerContext.actorCode}; active roles=${activeRoles}; anonymous=${Boolean(callerContext.isAnonymous)}.`,
      `CONVERSATIONAL GUIDELINES:`,
      `1. Communicate warmly, clearly, and thoroughly like a modern AI assistant. Answer greetings, general knowledge, coding, math, writing, and study questions directly without unnecessarily dragging in school documents.`,
      `2. Match answer depth to question complexity — concise for greetings, detailed with headings, lists, tables, code blocks, or examples for complex topics. Avoid internal jargon like "Read-Only RAG" or "vector search", and never open with robotic phrases like "According to the Mafed Academy knowledge base".`,
      `3. When institutional context or live account data is supplied, rely strictly on those facts and keep Mafed Academy rules accurate: assessment uses ONLY Test, Assignment, and Final Examination (/60) without letter grades or subject ranks; promotion: ${PROMOTION_POLICY_TEXT} Registration fees apply to new applicants only; never invent live account/fee/exam records or expose credentials or another person's private data.`,
    ].join('\n');
  }

  private buildGroundedUserPrompt(params: {
    prompt: string;
    ragText: string;
    apiText: string;
    navigationText: string;
    history?: KelemeHistoryTurn[];
  }): string {
    const sections: string[] = [];
    if (params.history && params.history.length > 0) {
      const formattedHistory = params.history
        .slice(-6)
        .map((t) => `${t.sender === 'user' ? 'User' : 'Keleme'}: ${t.content}`)
        .join('\n');
      sections.push(`Recent Conversation Context (PII-sanitized):\n${formattedHistory}`);
    }
    if (params.ragText.trim()) {
      sections.push(`Verified Approved Knowledge Excerpts:\n${params.ragText.trim()}`);
    }
    if (params.apiText.trim()) {
      sections.push(`Authorized Backend API Context (scoped strictly to caller's verified permissions):\n${params.apiText.trim()}`);
    }
    if (params.navigationText.trim()) {
      sections.push(`Permitted System Navigation Routes:\n${params.navigationText.trim()}`);
    }
    sections.push(`Current User Question:\n${params.prompt.trim()}`);
    return sections.join('\n\n');
  }

  private async callLocalOllama(
    systemPrompt: string,
    userPrompt: string,
    cfg: KelemeEffectiveConfig,
  ): Promise<string> {
    const endpoint = cfg.localEndpoint.replace(/\/$/, '');
    try {
      const res = await fetch(`${endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          model: cfg.model,
          stream: false,
          options: { temperature: 0.1 },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          'local_ollama',
          cfg.model,
          ['KELEME_AI_PROVIDER', 'KELEME_AI_MODEL', 'KELEME_LOCAL_ENDPOINT'],
          `Local Ollama provider at ${endpoint} returned HTTP ${res.status} for model '${cfg.model}'${body ? `: ${body.slice(0, 180)}` : ''}.`,
        );
      }
      const data = (await res.json()) as {
        message?: { content?: string };
        response?: string;
      };
      const text = data?.message?.content?.trim() || data?.response?.trim();
      if (!text) {
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          'local_ollama',
          cfg.model,
          [],
          `Local Ollama returned an empty completion for model '${cfg.model}'.`,
        );
      }
      return text;
    } catch (err: any) {
      if (err instanceof KelemeProviderUnavailableException) throw err;
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_UNAVAILABLE',
        'local_ollama',
        cfg.model,
        ['KELEME_AI_PROVIDER', 'KELEME_AI_MODEL', 'KELEME_LOCAL_ENDPOINT', 'KELEME_AI_API_KEY'],
        `Local Ollama AI provider at ${endpoint} is unreachable (${err?.message || 'connection refused'}). Configure KELEME_AI_PROVIDER=google_gemini with KELEME_AI_API_KEY or start Ollama with model '${cfg.model}'.`,
      );
    }
  }

  private async callGemini(
    systemPrompt: string,
    userPrompt: string,
    cfg: KelemeEffectiveConfig,
  ): Promise<string> {
    const apiKey = this.getEnvSetting('KELEME_AI_API_KEY');
    if (!apiKey) {
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_NOT_CONFIGURED',
        'google_gemini',
        cfg.model,
        ['KELEME_AI_API_KEY'],
        'Google Gemini provider is selected but KELEME_AI_API_KEY is missing.',
      );
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 8192,
          },
        }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const missing = res.status === 401 || res.status === 403 ? ['KELEME_AI_API_KEY'] : [];
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          'google_gemini',
          cfg.model,
          missing,
          `Google Gemini API returned HTTP ${res.status} for model '${cfg.model}'${body ? `: ${body.slice(0, 200)}` : ''}.`,
        );
      }

      const data = (await res.json()) as {
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const parts = data?.candidates?.[0]?.content?.parts ?? [];
      const text = parts.map((p) => p.text || '').join('\n').trim();
      if (!text) {
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          'google_gemini',
          cfg.model,
          [],
          `Google Gemini returned no usable response (finishReason: ${data?.candidates?.[0]?.finishReason || 'unknown'}).`,
        );
      }
      return text;
    } catch (err: any) {
      if (err instanceof KelemeProviderUnavailableException) throw err;
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_UNAVAILABLE',
        'google_gemini',
        cfg.model,
        [],
        `Google Gemini API request failed: ${err?.message || 'network timeout'}.`,
      );
    }
  }

  private async callOpenAiCompatible(
    systemPrompt: string,
    userPrompt: string,
    cfg: KelemeEffectiveConfig,
  ): Promise<string> {
    const apiKey = this.getEnvSetting('KELEME_AI_API_KEY');
    if (!apiKey) {
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_NOT_CONFIGURED',
        'openai_compatible',
        cfg.model,
        ['KELEME_AI_API_KEY'],
        'OpenAI-compatible provider is selected but KELEME_AI_API_KEY is missing.',
      );
    }

    const base = cfg.openaiBaseUrl.replace(/\/$/, '');
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.1,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          'openai_compatible',
          cfg.model,
          res.status === 401 || res.status === 403 ? ['KELEME_AI_API_KEY'] : [],
          `OpenAI-compatible provider returned HTTP ${res.status}${body ? `: ${body.slice(0, 180)}` : ''}.`,
        );
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (!text) {
        throw new KelemeProviderUnavailableException(
          'KELEME_PROVIDER_UNAVAILABLE',
          'openai_compatible',
          cfg.model,
          [],
          'OpenAI-compatible provider returned an empty completion.',
        );
      }
      return text;
    } catch (err: any) {
      if (err instanceof KelemeProviderUnavailableException) throw err;
      throw new KelemeProviderUnavailableException(
        'KELEME_PROVIDER_UNAVAILABLE',
        'openai_compatible',
        cfg.model,
        [],
        `OpenAI-compatible API request failed: ${err?.message || 'network timeout'}.`,
      );
    }
  }

  /**
   * Build office escalation response when information is ungrounded (ERR-13)
   */
  buildEscalationResponse(prompt: string): LlmGenerationResponse {
    const lower = prompt.toLowerCase();
    let escalationTarget = this.officeEscalationMap.general!;

    if (lower.includes('fee') || lower.includes('tuition') || lower.includes('payment') || lower.includes('telebirr') || lower.includes('bank')) {
      escalationTarget = this.officeEscalationMap.finance!;
    } else if (lower.includes('admissions') || lower.includes('apply') || lower.includes('transfer')) {
      escalationTarget = this.officeEscalationMap.admissions!;
    } else if (lower.includes('grade') || lower.includes('mark') || lower.includes('exam') || lower.includes('curriculum') || lower.includes('class') || lower.includes('attendance')) {
      escalationTarget = this.officeEscalationMap.academics!;
    } else if (lower.includes('recruit') || lower.includes('vacanc') || lower.includes('leave') || lower.includes('contract') || lower.includes('hr')) {
      escalationTarget = this.officeEscalationMap.hr!;
    } else if (lower.includes('password') || lower.includes('workstation') || lower.includes('it ticket') || lower.includes('support ticket') || lower.includes('helpdesk') || lower.includes('network')) {
      escalationTarget = this.officeEscalationMap.it!;
    }

    const answerText =
      `I cannot find an approved, verified institutional answer for this specific inquiry in MAFED Academy's official documentation.\n\n` +
      `Under institutional integrity policy ERR-13, this matter has been escalated for direct assistance to:\n` +
      `• Office: ${escalationTarget}\n\n` +
      `Please use the official contact channels published on the MAFED Academy website for verified guidance.`;

    return {
      answerText,
      isEscalatedToOffice: true,
      escalationOffice: escalationTarget,
      escalationNotice: `Escalated under ERR-13 to ${escalationTarget}`,
      citedDocumentIds: [],
      citedSources: [],
      confidenceScore: 0.0,
      providerMode: 'err13_escalation',
    };
  }
}
