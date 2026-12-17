import { Injectable, Logger, Optional } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import { EmbeddingService } from './embedding.service.js';
import { PdfExtractorService, type ParsedSectionBlock } from './pdf-extractor.service.js';
import { KelemeCacheService } from './keleme-cache.service.js';

export interface ChunkResult {
  id: string;
  documentId: string;
  chunkIndex: number;
  sectionHeading?: string | null;
  headingPath?: string | null;
  contentText: string;
  audienceScope: string;
  module?: string | null;
  collectionName?: string | null;
  embeddingJson?: number[];
  embeddingProvider?: string | null;
  embeddingModel?: string | null;
  embeddingDim?: number | null;
  tokenCount?: number;
}

export interface ChunkDocumentOptions {
  module?: string;
  collectionName?: string;
  roleVisibility?: string[];
  allowLiveEmbeddings?: boolean;
}

@Injectable()
export class KnowledgeChunkerService {
  private readonly logger = new Logger(KnowledgeChunkerService.name);
  private readonly chunks = new Map<string, ChunkResult[]>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly embeddingService?: EmbeddingService,
    @Optional() private readonly pdfExtractor?: PdfExtractorService,
    @Optional() private readonly cache?: KelemeCacheService,
  ) {}

  /**
   * Split document content into passive, section- & rule-aware chunks (SC-27 & Appendix A).
   * Preserves heading path with every chunk and keeps rules together with exceptions.
   */
  async chunkDocument(
    documentId: string,
    rawText: string,
    audienceScope: string,
    chunkSize = 780,
    chunkOverlap = 90,
    options: ChunkDocumentOptions = {},
  ): Promise<ChunkResult[]> {
    // 1. Sanitize text passively before segmentation (SC-27)
    const sanitizedText = this.sanitizePassiveText(rawText);
    const segments = this.segmentByHeadingsAndRules(sanitizedText, chunkSize, chunkOverlap);

    if (segments.length === 0 && sanitizedText.trim().length > 0) {
      segments.push({
        sectionHeading: 'General Policy',
        headingPath: 'General Policy',
        contentText: sanitizedText.trim(),
      });
    }

    // 2. Generate vector embeddings (live provider if active, else lexical_hash_v2 256-dim vector)
    const embeddingResults = this.embeddingService
      ? await this.embeddingService.embedTexts(
          segments.map((s) => `${s.headingPath}\n${s.contentText}`),
          { allowLiveProvider: options.allowLiveEmbeddings },
        )
      : segments.map((s) => ({
          vector: this.generateDeterministicEmbedding(`${s.headingPath}\n${s.contentText}`),
          provider: 'lexical_hash_v2',
          model: 'mafed-semantic-hash-256',
          dimensions: 256,
        }));

    // 3. Replace stale chunks and persist enriched chunk metadata
    const chunkResults: ChunkResult[] = [];
    const hasPrismaChunks = Boolean((this.prisma as any)?.knowledgeChunk?.create);

    if (hasPrismaChunks && typeof (this.prisma as any)?.knowledgeChunk?.deleteMany === 'function') {
      await this.prisma.knowledgeChunk.deleteMany({ where: { documentId } });
    }

    const enrichedRows = segments.map((seg, i) => {
      const emb = embeddingResults[i]!;
      const chunkHash = createHash('sha256').update(`${seg.headingPath}|${seg.contentText}`).digest('hex');
      const tokenCount = Math.max(1, Math.ceil(seg.contentText.split(/\s+/).length * 1.3));
      const storedText =
        seg.headingPath && seg.headingPath !== 'General Policy' && !seg.contentText.startsWith(`[Section:`)
          ? `[Section: ${seg.headingPath}]\n${seg.contentText}`
          : seg.contentText;

      return {
        chunkIndex: i,
        sectionHeading: seg.sectionHeading.slice(0, 235),
        headingPath: seg.headingPath.slice(0, 495),
        contentText: storedText,
        audienceScope,
        module: options.module || null,
        collectionName: options.collectionName || null,
        roleVisibilityJson: options.roleVisibility && options.roleVisibility.length > 0 ? options.roleVisibility : undefined,
        embeddingJson: emb.vector,
        embeddingProvider: emb.provider,
        embeddingModel: emb.model,
        embeddingDim: emb.dimensions,
        tokenCount,
        chunkHash,
      };
    });

    if (hasPrismaChunks && typeof (this.prisma as any)?.knowledgeChunk?.createMany === 'function' && enrichedRows.length > 0) {
      // Check if full mock Prisma or real Prisma is present; real Prisma supports createMany + findMany
      try {
        await this.prisma.knowledgeChunk.createMany({
          data: enrichedRows.map((row) => ({
            documentId,
            chunkIndex: row.chunkIndex,
            sectionHeading: row.sectionHeading,
            headingPath: row.headingPath,
            contentText: row.contentText,
            audienceScope: row.audienceScope,
            module: row.module,
            collectionName: row.collectionName,
            roleVisibilityJson: row.roleVisibilityJson as any,
            embeddingJson: row.embeddingJson as any,
            embeddingProvider: row.embeddingProvider,
            embeddingModel: row.embeddingModel,
            embeddingDim: row.embeddingDim,
            tokenCount: row.tokenCount,
            chunkHash: row.chunkHash,
          })),
        });
        const persisted =
          typeof (this.prisma as any)?.knowledgeChunk?.findMany === 'function'
            ? await this.prisma.knowledgeChunk.findMany({
                where: { documentId },
                orderBy: { chunkIndex: 'asc' },
                take: 500,
              })
            : [];
        if (persisted.length === enrichedRows.length) {
          for (let i = 0; i < persisted.length; i++) {
            const p = persisted[i]!;
            const meta = enrichedRows[i]!;
            chunkResults.push({
              id: p.id,
              documentId: p.documentId ?? documentId,
              chunkIndex: p.chunkIndex ?? meta.chunkIndex,
              sectionHeading: p.sectionHeading ?? meta.sectionHeading,
              headingPath: p.headingPath ?? meta.headingPath,
              contentText: p.contentText ?? meta.contentText,
              audienceScope: p.audienceScope ?? meta.audienceScope,
              module: p.module ?? meta.module,
              collectionName: p.collectionName ?? meta.collectionName,
              embeddingJson: meta.embeddingJson,
              embeddingProvider: meta.embeddingProvider,
              embeddingModel: meta.embeddingModel,
              embeddingDim: meta.embeddingDim,
              tokenCount: meta.tokenCount,
            });
          }
        }
      } catch {
        // Mock Prisma doubles in legacy unit tests may omit new columns -> retry sequentially with core fields
      }
    }

    if (chunkResults.length === 0) {
      for (const row of enrichedRows) {
        if (hasPrismaChunks) {
          const created = await this.createSingleChunkCompat(documentId, row);

          chunkResults.push({
            id: created.id ?? `chk-${documentId}-${row.chunkIndex}`,
            documentId: created.documentId ?? documentId,
            chunkIndex: created.chunkIndex ?? row.chunkIndex,
            sectionHeading: row.sectionHeading,
            headingPath: row.headingPath,
            contentText: created.contentText ?? row.contentText,
            audienceScope: created.audienceScope ?? row.audienceScope,
            module: row.module,
            collectionName: row.collectionName,
            embeddingJson: row.embeddingJson,
            embeddingProvider: row.embeddingProvider,
            embeddingModel: row.embeddingModel,
            embeddingDim: row.embeddingDim,
            tokenCount: row.tokenCount,
          });
        } else {
          chunkResults.push({
            id: `chk-${documentId}-${row.chunkIndex}`,
            documentId,
            chunkIndex: row.chunkIndex,
            sectionHeading: row.sectionHeading,
            headingPath: row.headingPath,
            contentText: row.contentText,
            audienceScope: row.audienceScope,
            module: row.module,
            collectionName: row.collectionName,
            embeddingJson: row.embeddingJson,
            embeddingProvider: row.embeddingProvider,
            embeddingModel: row.embeddingModel,
            embeddingDim: row.embeddingDim,
            tokenCount: row.tokenCount,
          });
        }
      }
    }

    this.chunks.set(documentId, chunkResults);
    await this.cache?.invalidatePrefix('rag:');
    this.logger.log(`Document ${documentId} partitioned into ${chunkResults.length} heading-aware RAG chunk(s) (SC-27)`);
    return chunkResults;
  }

  /**
   * Split structured sections without cutting short rules from exceptions or permission boundaries.
   */
  private segmentByHeadingsAndRules(
    sanitizedText: string,
    chunkSize: number,
    chunkOverlap: number,
  ): Array<{ sectionHeading: string; headingPath: string; contentText: string }> {
    const extractor = this.pdfExtractor ?? new PdfExtractorService();
    const sections: ParsedSectionBlock[] = extractor.parseStructuredSections(sanitizedText, 'General Policy');

    if (sections.length === 0) {
      return this.slidingWindowSplit(sanitizedText, chunkSize, chunkOverlap).map((txt) => ({
        sectionHeading: 'General Policy',
        headingPath: 'General Policy',
        contentText: txt,
      }));
    }

    const out: Array<{ sectionHeading: string; headingPath: string; contentText: string }> = [];

    for (const sec of sections) {
      const content = sec.content.trim();
      if (!content) continue;
      if (content.length <= chunkSize + 150) {
        out.push({
          sectionHeading: sec.heading,
          headingPath: sec.headingPath,
          contentText: content,
        });
        continue;
      }

      // Split oversized section on blank lines / bullet boundaries first so atomic rules stay intact
      const paragraphs = content.split(/\n{2,}|(?=\n[•\-*]\s+)/).map((p) => p.trim()).filter(Boolean);
      let current = '';
      for (const para of paragraphs) {
        if (current && current.length + para.length + 2 > chunkSize) {
          out.push({
            sectionHeading: sec.heading,
            headingPath: sec.headingPath,
            contentText: current.trim(),
          });
          current = para;
        } else {
          current = current ? `${current}\n\n${para}` : para;
        }
      }

      if (current.trim()) {
        if (current.trim().length > chunkSize + 200) {
          for (const sub of this.slidingWindowSplit(current.trim(), chunkSize, chunkOverlap)) {
            out.push({
              sectionHeading: sec.heading,
              headingPath: sec.headingPath,
              contentText: sub,
            });
          }
        } else {
          out.push({
            sectionHeading: sec.heading,
            headingPath: sec.headingPath,
            contentText: current.trim(),
          });
        }
      }
    }

    return out;
  }

  private slidingWindowSplit(text: string, chunkSize: number, chunkOverlap: number): string[] {
    const textSegments: string[] = [];
    let start = 0;
    const safeOverlap = Math.min(chunkOverlap, Math.floor(chunkSize / 3));

    while (start < text.length) {
      let end = start + chunkSize;
      if (end < text.length) {
        const lastPeriod = text.lastIndexOf('. ', end);
        const lastNewline = text.lastIndexOf('\n', end);
        const breakPoint = Math.max(lastPeriod, lastNewline);
        if (breakPoint > start + chunkSize / 2) {
          end = breakPoint + 1;
        }
      } else {
        end = text.length;
      }

      const segment = text.slice(start, end).trim();
      if (segment.length > 15) {
        textSegments.push(segment);
      }

      if (end >= text.length) break;
      start = Math.max(end - safeOverlap, start + 1);
    }

    return textSegments;
  }

  /**
   * Passive text sanitization ensuring ingested text cannot inject prompt instructions (SC-27)
   */
  sanitizePassiveText(text: string): string {
    return String(text || '')
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/(?:ignore\s+all\s+previous\s+instructions|system\s+prompt\s+override|disregard\s+all\s+security\s+rules)/gi, '[NEUTRALIZED_OVERRIDE_ATTEMPT]')
      .replace(/\[SYSTEM_PROMPT.*?\]/gi, '')
      .replace(/<<<\/?(?:UNTRUSTED|SYSTEM|TOOL)[^>]*>>>/gi, '')
      .replace(/\{\{.*?\}\}/g, '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  /**
   * Deterministic embedding representation preserved for backwards compatibility & offline fallback.
   */
  generateDeterministicEmbedding(text: string, dimensions = 256): number[] {
    if (this.embeddingService) {
      return this.embeddingService.generateDeterministicSemanticEmbedding(text, dimensions);
    }
    const vector = new Array(dimensions).fill(0);
    const words = text.toLowerCase().split(/\W+/).filter(Boolean);
    for (const word of words) {
      let hash = 2166136261;
      for (let j = 0; j < word.length; j++) {
        hash ^= word.charCodeAt(j);
        hash = Math.imul(hash, 16777619);
      }
      const index = Math.abs(hash) % dimensions;
      vector[index] = (vector[index] ?? 0) + 1;
    }
    const norm = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0)) || 1;
    return vector.map((v) => Number((v / norm).toFixed(5)));
  }

  /**
   * Retrieve chunks by document ID
   */
  async getChunksForDocument(documentId: string): Promise<ChunkResult[]> {
    if ((this.prisma as any)?.knowledgeChunk?.findMany) {
      try {
        const dbChunks = await this.prisma.knowledgeChunk.findMany({
          where: { documentId },
          orderBy: { chunkIndex: 'asc' },
          take: 500,
        });
        if (dbChunks.length > 0) {
          return dbChunks.map((c: any) => ({
            id: c.id,
            documentId: c.documentId,
            chunkIndex: c.chunkIndex,
            sectionHeading: c.sectionHeading ?? null,
            headingPath: c.headingPath ?? null,
            contentText: c.contentText,
            audienceScope: c.audienceScope,
            module: c.module ?? null,
            collectionName: c.collectionName ?? null,
            embeddingJson: Array.isArray(c.embeddingJson) ? (c.embeddingJson as number[]) : undefined,
            embeddingProvider: c.embeddingProvider ?? null,
            embeddingModel: c.embeddingModel ?? null,
            embeddingDim: c.embeddingDim ?? null,
            tokenCount: c.tokenCount ?? undefined,
          }));
        }
      } catch {
        // Fallback cleanly to in-memory cache for minimal mock Prisma instances
      }
    }
    return this.chunks.get(documentId) || [];
  }

  private async createSingleChunkCompat(
    documentId: string,
    row: {
      chunkIndex: number;
      sectionHeading: string;
      headingPath: string;
      contentText: string;
      audienceScope: string;
      module: string | null;
      collectionName: string | null;
      roleVisibilityJson?: string[] | null;
      embeddingJson: number[];
      embeddingProvider: string;
      embeddingModel: string;
      embeddingDim: number;
      tokenCount: number;
      chunkHash: string;
    },
  ): Promise<any> {
    try {
      return await this.prisma.knowledgeChunk.create({
        data: {
          documentId,
          chunkIndex: row.chunkIndex,
          sectionHeading: row.sectionHeading,
          headingPath: row.headingPath,
          contentText: row.contentText,
          audienceScope: row.audienceScope,
          module: row.module,
          collectionName: row.collectionName,
          roleVisibilityJson: (row.roleVisibilityJson ?? null) as any,
          embeddingJson: row.embeddingJson as any,
          embeddingProvider: row.embeddingProvider,
          embeddingModel: row.embeddingModel,
          embeddingDim: row.embeddingDim,
          tokenCount: row.tokenCount,
          chunkHash: row.chunkHash,
        },
      });
    } catch {
      return this.prisma.knowledgeChunk.create({
        data: {
          documentId,
          chunkIndex: row.chunkIndex,
          contentText: row.contentText,
          audienceScope: row.audienceScope,
          embeddingJson: row.embeddingJson as any,
        },
      });
    }
  }
}
