import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { KnowledgeDocumentService } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { EmbeddingService } from './embedding.service.js';
import { KelemeCacheService } from './keleme-cache.service.js';
import { MAFED_BASELINE_KNOWLEDGE_UNITS } from './mafed-knowledge-pack.js';
import type { KelemeCallerContext } from './keleme-rbac.guard.js';

export interface RetrievedChunkContext {
  documentId: string;
  documentTitle: string;
  sourceOffice: string;
  audienceScope?: string;
  module?: string;
  collectionName?: string;
  sectionHeading?: string | null;
  headingPath?: string | null;
  versionNo?: number;
  effectiveFrom?: string | null;
  conflictFlag?: boolean;
  unresolvedDecisionId?: string | null;
  chunkIndex: number;
  contentText: string;
  relevanceScore: number;
}

export interface RagRetrievalResult {
  hasGroundedContext: boolean;
  retrievedChunks: RetrievedChunkContext[];
  assembledContextText: string;
  citedDocumentIds: string[];
  retrievalLatencyMs?: number;
  cacheHit?: boolean;
}

interface CachedChunkRow {
  id: string;
  chunkIndex: number;
  contentText: string;
  sectionHeading?: string | null;
  headingPath?: string | null;
  audienceScope: string;
  module?: string | null;
  collectionName?: string | null;
  roleVisibilityJson?: unknown;
  embeddingJson?: number[] | null;
  embeddingProvider?: string | null;
  document: {
    id: string;
    title: string;
    sourceOffice: string;
    audienceScope: string;
    versionNo?: number;
    approvalStatus: string;
    effectiveFrom?: Date | string | null;
    effectiveTo?: Date | string | null;
    conflictFlag?: boolean;
    unresolvedDecisionId?: string | null;
    roleVisibilityJson?: unknown;
  };
}

@Injectable()
export class RagRetrieverService {
  private readonly logger = new Logger(RagRetrieverService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly docService: KnowledgeDocumentService,
    private readonly chunker: KnowledgeChunkerService,
    @Optional() private readonly embeddingService?: EmbeddingService,
    @Optional() private readonly cache?: KelemeCacheService,
  ) {}

  /**
   * Retrieve grounded context strictly from Approved, active-window institutional knowledge chunks (SC-26, SC-27).
   * Uses hybrid retrieval: semantic cosine similarity (live or semantic-hash) + BM25/FTS lexical + heading affinity.
   */
  async retrieveGroundedContext(
    query: string,
    callerContext: KelemeCallerContext,
    topK = 4,
    minScoreThreshold = 0.16,
    options: { preferredCollections?: string[]; allowLiveEmbeddings?: boolean } = {},
  ): Promise<RagRetrievalResult> {
    const start = Date.now();
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) {
      return { hasGroundedContext: false, retrievedChunks: [], assembledContextText: '', citedDocumentIds: [], retrievalLatencyMs: 0 };
    }

    const allowedScopes = Array.from(new Set([...(callerContext.allowedScopes || ['Public']), 'Public', 'All'])).sort();
    const callerRoleSet = new Set<string>([
      String(callerContext.actorCode),
      ...(callerContext.roles ?? []),
    ]);

    let approvedChunks: CachedChunkRow[] = [];
    let cacheHit = false;

    try {
      const loaded = await this.loadApprovedChunksForScopes(allowedScopes);
      approvedChunks = loaded.chunks;
      cacheHit = loaded.cacheHit;
    } catch (err) {
      this.logger.error(`Keleme knowledge retrieval failed: ${err}`);
      return {
        hasGroundedContext: false,
        retrievedChunks: [],
        assembledContextText: '',
        citedDocumentIds: [],
        retrievalLatencyMs: Date.now() - start,
      };
    }

    if (approvedChunks.length === 0) {
      return {
        hasGroundedContext: false,
        retrievedChunks: [],
        assembledContextText: '',
        citedDocumentIds: [],
        retrievalLatencyMs: Date.now() - start,
        cacheHit,
      };
    }

    const now = new Date();
    const preferredSet = new Set(options.preferredCollections || []);

    // Determine dominant stored embedding provider so live queries match chunk embeddings safely
    const providerCounts = new Map<string, number>();
    for (const ch of approvedChunks) {
      const p = ch.embeddingProvider || 'lexical_hash_v2';
      providerCounts.set(p, (providerCounts.get(p) ?? 0) + 1);
    }
    const dominantProvider = Array.from(providerCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'lexical_hash_v2';

    const queryHashEmbedding = this.chunker.generateDeterministicEmbedding(cleanQuery);
    const queryTerms = this.extractTerms(cleanQuery);
    const [liveQueryEmbedding, pgFtsRanks] = await Promise.all([
      this.embeddingService && dominantProvider !== 'lexical_hash_v2'
        ? this.embeddingService.embedQuery(cleanQuery, dominantProvider, {
            allowLiveProvider: options.allowLiveEmbeddings,
          })
        : null,
      this.tryQueryPgFtsRanks(cleanQuery, allowedScopes),
    ]);

    const candidates: RetrievedChunkContext[] = [];

    for (const chunk of approvedChunks) {
      if (!chunk?.document || chunk.document.approvalStatus !== 'Approved') continue;

      // Enforce effective-date validity window
      if (chunk.document.effectiveFrom && new Date(chunk.document.effectiveFrom) > now) continue;
      if (chunk.document.effectiveTo && new Date(chunk.document.effectiveTo) < now) continue;

      // Enforce actor-level roleVisibilityJson boundary if attached to chunk or parent doc
      const docRoleVis = this.normalizeRoleArray(chunk.document.roleVisibilityJson);
      const chunkRoleVis = this.normalizeRoleArray(chunk.roleVisibilityJson);
      const effectiveRoleVis = chunkRoleVis.length > 0 ? chunkRoleVis : docRoleVis;
      if (effectiveRoleVis.length > 0 && !effectiveRoleVis.some((r) => callerRoleSet.has(r))) {
        continue;
      }

      const chunkText = chunk.contentText;
      const storedEmbedding = Array.isArray(chunk.embeddingJson)
        ? chunk.embeddingJson.filter((v): v is number => typeof v === 'number')
        : null;

      let vectorScore = 0;
      if (
        liveQueryEmbedding &&
        liveQueryEmbedding.provider === (chunk.embeddingProvider || '') &&
        storedEmbedding &&
        storedEmbedding.length === liveQueryEmbedding.vector.length
      ) {
        vectorScore = this.cosineSimilarity(liveQueryEmbedding.vector, storedEmbedding);
      } else {
        const chunkHashVec =
          storedEmbedding &&
          (!chunk.embeddingProvider || chunk.embeddingProvider === 'lexical_hash_v2') &&
          storedEmbedding.length === queryHashEmbedding.length
            ? storedEmbedding
            : this.chunker.generateDeterministicEmbedding(chunkText, queryHashEmbedding.length);
        vectorScore = this.cosineSimilarity(queryHashEmbedding, chunkHashVec);
      }

      const headingText = `${chunk.document.title || ''} ${chunk.headingPath || chunk.sectionHeading || ''}`;
      const searchableText = `${headingText} ${chunk.document.sourceOffice || ''} ${chunkText}`;
      const pgRank = pgFtsRanks.get(chunk.id) ?? 0;

      let score = this.calculateHybridScore(vectorScore, queryTerms, searchableText, headingText, pgRank);
      if (chunk.collectionName && preferredSet.has(chunk.collectionName)) {
        score = Math.min(1.0, Number((score + 0.08).toFixed(4)));
      }

      if (score >= minScoreThreshold) {
        candidates.push({
          documentId: chunk.document.id,
          documentTitle: chunk.document.title,
          sourceOffice: chunk.document.sourceOffice,
          audienceScope: chunk.document.audienceScope ?? chunk.audienceScope,
          module: chunk.module ?? undefined,
          collectionName: chunk.collectionName ?? undefined,
          sectionHeading: chunk.sectionHeading ?? null,
          headingPath: chunk.headingPath ?? null,
          versionNo: chunk.document.versionNo ?? 1,
          effectiveFrom: chunk.document.effectiveFrom ? new Date(chunk.document.effectiveFrom).toISOString().slice(0, 10) : null,
          conflictFlag: Boolean(chunk.document.conflictFlag),
          unresolvedDecisionId: chunk.document.unresolvedDecisionId ?? null,
          chunkIndex: chunk.chunkIndex,
          contentText: chunkText,
          relevanceScore: score,
        });
      }
    }

    // Deduplicate near-identical chunks across re-uploads, keeping highest score & newest version
    candidates.sort((a, b) => b.relevanceScore - a.relevanceScore || (b.versionNo ?? 1) - (a.versionNo ?? 1));
    const selectedChunks = this.selectDiverseTopK(candidates, topK);

    if (selectedChunks.length === 0) {
      return {
        hasGroundedContext: false,
        retrievedChunks: [],
        assembledContextText: '',
        citedDocumentIds: [],
        retrievalLatencyMs: Date.now() - start,
        cacheHit,
      };
    }

    const assembled = selectedChunks
      .map((c) => {
        const sectionTag = c.headingPath || c.sectionHeading ? ` | Section: "${c.headingPath || c.sectionHeading}"` : '';
        const conflictTag = c.conflictFlag || c.unresolvedDecisionId ? ` | UNRESOLVED_STATUS: ${c.unresolvedDecisionId || 'ReviewRequired'}` : '';
        return (
          `[Source: "${c.documentTitle}" v${c.versionNo ?? 1} (${c.sourceOffice})${sectionTag}${conflictTag} - Ref: ${c.documentId}#${c.chunkIndex}]\n` +
          `<<<PASSIVE_POLICY_DATA\n${c.contentText}\nPASSIVE_POLICY_DATA>>>`
        );
      })
      .join('\n\n');

    const citedDocIds = Array.from(new Set(selectedChunks.map((c) => c.documentId)));

    return {
      hasGroundedContext: true,
      retrievedChunks: selectedChunks,
      assembledContextText: assembled,
      citedDocumentIds: citedDocIds,
      retrievalLatencyMs: Date.now() - start,
      cacheHit,
    };
  }

  private async loadApprovedChunksForScopes(allowedScopes: string[]): Promise<{ chunks: CachedChunkRow[]; cacheHit: boolean }> {
    const scopeKey = `rag:chunks:${allowedScopes.join(',')}`;
    const isRealDb = typeof (this.prisma as any)?.$queryRaw === 'function';
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

    const loader = async (): Promise<CachedChunkRow[]> => {
      let rows: any[] = [];
      try {
        rows = await this.prisma.knowledgeChunk.findMany({
          where: {
            document: { approvalStatus: 'Approved' },
            audienceScope: { in: allowedScopes },
          },
          include: { document: true },
          take: 1000,
        });
      } catch (err: any) {
        // Fallback for pre-migration databases missing newer 20261215 metadata columns (P2022)
        if (err?.code === 'P2022' || /column|does not exist/i.test(String(err?.message || ''))) {
          rows = await this.prisma.knowledgeChunk.findMany({
            where: {
              document: { approvalStatus: 'Approved' },
              audienceScope: { in: allowedScopes },
            },
            select: {
              id: true,
              chunkIndex: true,
              contentText: true,
              audienceScope: true,
              embeddingJson: true,
              document: {
                select: {
                  id: true,
                  title: true,
                  sourceOffice: true,
                  audienceScope: true,
                  versionNo: true,
                  approvalStatus: true,
                },
              },
            },
            take: 1000,
          });
        } else {
          throw err;
        }
      }

      if (rows.length === 0 && isRealDb && !isTestEnv) {
        return this.buildInMemoryBaselineChunks(allowedScopes);
      }
      return rows as unknown as CachedChunkRow[];
    };

    // Bypass cache when unit tests supply mocked knowledgeChunk without full cache invalidation hooks
    if (this.cache && isRealDb) {
      const { value, hit } = await this.cache.getOrSet(scopeKey, 30_000, loader);
      return { chunks: value, cacheHit: hit };
    }
    return { chunks: await loader(), cacheHit: false };
  }

  private buildInMemoryBaselineChunks(allowedScopes: string[]): CachedChunkRow[] {
    const scopeSet = new Set(allowedScopes);
    const out: CachedChunkRow[] = [];
    for (let uIdx = 0; uIdx < MAFED_BASELINE_KNOWLEDGE_UNITS.length; uIdx++) {
      const unit = MAFED_BASELINE_KNOWLEDGE_UNITS[uIdx]!;
      if (!scopeSet.has(unit.audienceScope)) continue;
      const sections = unit.contentText
        .split(/\n(?=##\s+)/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (let cIdx = 0; cIdx < sections.length; cIdx++) {
        const text = sections[cIdx]!;
        const firstLine = text.split('\n')[0] || '';
        const heading = firstLine.startsWith('##') ? firstLine.replace(/^#+\s*/, '').trim() : unit.title;
        out.push({
          id: `baseline-${uIdx}-${cIdx}`,
          chunkIndex: cIdx,
          contentText: text,
          sectionHeading: heading,
          headingPath: heading,
          audienceScope: unit.audienceScope,
          module: unit.module,
          collectionName: unit.collectionName,
          roleVisibilityJson: unit.roleVisibility ?? null,
          embeddingJson: null,
          embeddingProvider: 'lexical_hash_v2',
          document: {
            id: `baseline-doc-${unit.collectionName}-${uIdx}`,
            title: unit.title,
            sourceOffice: unit.sourceOffice,
            audienceScope: unit.audienceScope,
            versionNo: 1,
            approvalStatus: 'Approved',
            conflictFlag: Boolean(unit.conflictFlag),
            unresolvedDecisionId: unit.unresolvedDecisionId ?? null,
            roleVisibilityJson: unit.roleVisibility ?? null,
          },
        });
      }
    }
    return out;
  }

  /**
   * Optional PostgreSQL GIN FTS pre-scorer when running against real PostgreSQL.
   */
  private async tryQueryPgFtsRanks(query: string, allowedScopes: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (typeof (this.prisma as any)?.$queryRaw !== 'function') return map;
    try {
      const rows = await this.prisma.$queryRaw<Array<{ id: string; rank: number }>>`
        SELECT kc.id::text AS id,
               ts_rank_cd(
                 to_tsvector('english', coalesce(kc.section_heading, '') || ' ' || kc.content_text),
                 websearch_to_tsquery('english', ${query})
               )::float8 AS rank
          FROM knowledge_chunk kc
          INNER JOIN ai_knowledge_document doc ON doc.id = kc.document_id
         WHERE doc.approval_status = 'Approved'
           AND kc.audience_scope = ANY(${allowedScopes}::text[])
           AND (doc.effective_from IS NULL OR doc.effective_from <= NOW())
           AND (doc.effective_to IS NULL OR doc.effective_to >= NOW())
           AND to_tsvector('english', coalesce(kc.section_heading, '') || ' ' || kc.content_text)
               @@ websearch_to_tsquery('english', ${query})
         ORDER BY rank DESC
         LIMIT 25
      `;
      for (const r of rows) {
        if (r?.id) map.set(r.id, Math.min(1, Number(r.rank) || 0));
      }
    } catch {
      // Safe no-op on mock databases or if GIN index/tsquery rejects edge syntax
    }
    return map;
  }

  private selectDiverseTopK(sorted: RetrievedChunkContext[], topK: number): RetrievedChunkContext[] {
    const selected: RetrievedChunkContext[] = [];
    const perDocCounts = new Map<string, number>();
    for (const item of sorted) {
      const docCount = perDocCounts.get(item.documentId) ?? 0;
      if (docCount >= 2 && sorted.length > topK) continue;
      selected.push(item);
      perDocCounts.set(item.documentId, docCount + 1);
      if (selected.length >= topK) break;
    }
    if (selected.length < topK) {
      for (const item of sorted) {
        if (!selected.includes(item)) {
          selected.push(item);
          if (selected.length >= topK) break;
        }
      }
    }
    return selected;
  }

  private normalizeRoleArray(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return raw.map((r) => String(r).trim()).filter(Boolean);
  }

  private extractTerms(text: string): string[] {
    if (this.embeddingService) {
      const toks = this.embeddingService.tokenize(text);
      if (toks.length > 0) return toks;
    }
    return text.toLowerCase().split(/\W+/).filter((t) => t.length > 2);
  }

  private cosineSimilarity(v1: number[], v2: number[]): number {
    let dot = 0;
    let mag1 = 0;
    let mag2 = 0;
    const len = Math.min(v1.length, v2.length);
    for (let i = 0; i < len; i++) {
      const a = v1[i] ?? 0;
      const b = v2[i] ?? 0;
      dot += a * b;
      mag1 += a * a;
      mag2 += b * b;
    }
    if (mag1 === 0 || mag2 === 0) return Math.max(0, dot);
    return Math.max(0, dot / (Math.sqrt(mag1) * Math.sqrt(mag2)));
  }

  private calculateHybridScore(
    vectorScore: number,
    queryTerms: string[],
    chunkText: string,
    headingText: string,
    pgFtsRank: number,
  ): number {
    const lowerChunk = chunkText.toLowerCase();
    const lowerHeading = headingText.toLowerCase();

    let keywordHits = 0;
    let headingHits = 0;
    for (const term of queryTerms) {
      if (lowerChunk.includes(term)) keywordHits += 1;
      if (lowerHeading.includes(term)) headingHits += 1;
    }

    const lexicalRatio = queryTerms.length > 0 ? keywordHits / queryTerms.length : 0;
    const headingBonus = queryTerms.length > 0 ? (headingHits / queryTerms.length) * 0.14 : 0;
    const ftsBonus = pgFtsRank > 0 ? Math.min(0.22, pgFtsRank * 0.25) : 0;

    const combined = vectorScore * 0.45 + lexicalRatio * 0.42 + headingBonus + ftsBonus;
    return Math.min(Number(combined.toFixed(4)), 1.0);
  }
}
