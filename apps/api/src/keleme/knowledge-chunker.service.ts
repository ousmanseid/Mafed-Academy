import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface ChunkResult {
  id: string;
  documentId: string;
  chunkIndex: number;
  contentText: string;
  audienceScope: string;
  embeddingJson?: number[];
}

@Injectable()
export class KnowledgeChunkerService {
  private readonly logger = new Logger(KnowledgeChunkerService.name);
  private readonly chunks = new Map<string, ChunkResult[]>();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Split document content into passive text chunks (SC-27)
   */
  async chunkDocument(
    documentId: string,
    rawText: string,
    audienceScope: string,
    chunkSize = 600,
    chunkOverlap = 80
  ): Promise<ChunkResult[]> {
    // 1. Sanitize text: strip dangerous tags and normalize whitespace (SC-27)
    const sanitizedText = this.sanitizePassiveText(rawText);

    // 2. Split text into overlapping segments
    const textSegments: string[] = [];
    let start = 0;

    while (start < sanitizedText.length) {
      let end = start + chunkSize;
      if (end < sanitizedText.length) {
        // Try breaking at a sentence or newline boundary
        const lastPeriod = sanitizedText.lastIndexOf('. ', end);
        const lastNewline = sanitizedText.lastIndexOf('\n', end);
        const breakPoint = Math.max(lastPeriod, lastNewline);
        if (breakPoint > start + chunkSize / 2) {
          end = breakPoint + 1;
        }
      } else {
        end = sanitizedText.length;
      }

      const segment = sanitizedText.slice(start, end).trim();
      if (segment.length > 20) {
        textSegments.push(segment);
      }

      start = end - chunkOverlap;
      if (start >= sanitizedText.length - chunkOverlap) break;
    }

    if (textSegments.length === 0 && sanitizedText.trim().length > 0) {
      textSegments.push(sanitizedText.trim());
    }

    // 3. Clear stale chunks and persist sanitized chunks with deterministic embeddings
    const chunkResults: ChunkResult[] = [];
    const hasPrismaChunks = Boolean((this.prisma as any)?.knowledgeChunk?.create);

    if (hasPrismaChunks && typeof (this.prisma as any)?.knowledgeChunk?.deleteMany === 'function') {
      await this.prisma.knowledgeChunk.deleteMany({ where: { documentId } });
    }

    for (let i = 0; i < textSegments.length; i++) {
      const content = textSegments[i]!;
      const embedding = this.generateDeterministicEmbedding(content);

      if (hasPrismaChunks) {
        const created = await this.prisma.knowledgeChunk.create({
          data: {
            documentId,
            chunkIndex: i,
            contentText: content,
            audienceScope,
            embeddingJson: embedding as any,
          },
        });

        chunkResults.push({
          id: created.id,
          documentId: created.documentId,
          chunkIndex: created.chunkIndex,
          contentText: created.contentText,
          audienceScope: created.audienceScope,
          embeddingJson: embedding,
        });
      } else {
        const chunkId = `chk-${documentId}-${i}`;
        chunkResults.push({
          id: chunkId,
          documentId,
          chunkIndex: i,
          contentText: content,
          audienceScope,
          embeddingJson: embedding,
        });
      }
    }

    this.chunks.set(documentId, chunkResults);
    this.logger.log(`Document ${documentId} partitioned into ${chunkResults.length} RAG chunks (SC-27)`);
    return chunkResults;
  }

  /**
   * Passive text sanitization ensuring text cannot inject prompt instructions (SC-27)
   */
  sanitizePassiveText(text: string): string {
    return text
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<[^>]+>/g, '') // strip HTML tags
      .replace(/(?:ignore\s+all\s+previous\s+instructions|system\s+prompt\s+override)/gi, '[NEUTRALIZED_OVERRIDE_ATTEMPT]')
      .replace(/\[SYSTEM_PROMPT.*?\]/gi, '') // strip system prompt injection attempts
      .replace(/\{\{.*?\}\}/g, '') // strip template injection
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  /**
   * Deterministic embedding representation for semantic/keyword retrieval (INT-11)
   */
  generateDeterministicEmbedding(text: string, dimensions = 32): number[] {
    const vector = new Array(dimensions).fill(0);
    const words = text.toLowerCase().split(/\W+/).filter(Boolean);

    for (let i = 0; i < words.length; i++) {
      const word = words[i]!;
      let hash = 0;
      for (let j = 0; j < word.length; j++) {
        hash = (hash << 5) - hash + word.charCodeAt(j);
        hash |= 0;
      }
      const index = Math.abs(hash) % dimensions;
      vector[index] = (vector[index] ?? 0) + 1;
    }

    // Normalize vector
    const norm = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0)) || 1;
    return vector.map((v) => Number((v / norm).toFixed(4)));
  }

  /**
   * Retrieve chunks by document ID
   */
  async getChunksForDocument(documentId: string): Promise<ChunkResult[]> {
    const cached = this.chunks.get(documentId);
    if (cached) return cached;

    try {
      const list = await this.prisma.knowledgeChunk.findMany({
        where: { documentId },
        orderBy: { chunkIndex: 'asc' },
      });
      return list.map((c) => ({
        id: c.id,
        documentId: c.documentId,
        chunkIndex: c.chunkIndex,
        contentText: c.contentText,
        audienceScope: c.audienceScope,
      }));
    } catch {
      return [];
    }
  }
}
