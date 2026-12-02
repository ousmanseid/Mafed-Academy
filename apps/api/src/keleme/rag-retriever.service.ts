import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { KnowledgeDocumentService } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { KelemeCallerContext } from './keleme-rbac.guard.js';

export interface RetrievedChunkContext {
  documentId: string;
  documentTitle: string;
  sourceOffice: string;
  audienceScope?: string;
  chunkIndex: number;
  contentText: string;
  relevanceScore: number;
}

export interface RagRetrievalResult {
  hasGroundedContext: boolean;
  retrievedChunks: RetrievedChunkContext[];
  assembledContextText: string;
  citedDocumentIds: string[];
}

@Injectable()
export class RagRetrieverService {
  private readonly logger = new Logger(RagRetrieverService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly docService: KnowledgeDocumentService,
    private readonly chunker: KnowledgeChunkerService,
  ) {}

  /**
   * Retrieve grounded context strictly from approved institutional knowledge chunks (SC-26, SC-27).
   */
  async retrieveGroundedContext(
    query: string,
    callerContext: KelemeCallerContext,
    topK = 3,
    minScoreThreshold = 0.18,
  ): Promise<RagRetrievalResult> {
    const queryEmbedding = this.chunker.generateDeterministicEmbedding(query);
    const queryTerms = query
      .toLowerCase()
      .split(/\W+/)
      .filter((t) => t.length > 2);

    const candidates: RetrievedChunkContext[] = [];
    const allowedScopes = callerContext.allowedScopes || ['Public'];

    // ZERO-MOCK: only approved knowledge chunks persisted in the institutional repository may be used.
    const allowedChunkScopes = Array.from(new Set([...allowedScopes, 'Public', 'All']));

    let approvedChunks: any[] = [];
    try {
      approvedChunks = await this.prisma.knowledgeChunk.findMany({
        where: {
          document: { approvalStatus: 'Approved' },
          audienceScope: { in: allowedChunkScopes },
        },
        include: { document: true },
      });
    } catch (err) {
      this.logger.error(`Keleme knowledge retrieval failed: ${err}`);
      return {
        hasGroundedContext: false,
        retrievedChunks: [],
        assembledContextText: '',
        citedDocumentIds: [],
      };
    }

    for (const chunk of approvedChunks) {
      if (!chunk?.document || chunk.document.approvalStatus !== 'Approved') continue;
      const chunkText = chunk.contentText;
      const storedEmbedding = chunk.embeddingJson;
      const chunkEmbedding =
        Array.isArray(storedEmbedding) && storedEmbedding.every((v) => typeof v === 'number')
          ? (storedEmbedding as number[])
          : this.chunker.generateDeterministicEmbedding(chunkText);
      const searchableText = `${chunk.document.title || ''} ${chunk.document.sourceOffice || ''} ${chunkText}`;
      const score = this.calculateSimilarity(queryEmbedding, chunkEmbedding, queryTerms, searchableText);

      if (score >= minScoreThreshold) {
        candidates.push({
          documentId: chunk.document.id,
          documentTitle: chunk.document.title,
          sourceOffice: chunk.document.sourceOffice,
          audienceScope: chunk.document.audienceScope ?? chunk.audienceScope,
          chunkIndex: chunk.chunkIndex,
          contentText: chunkText,
          relevanceScore: score,
        });
      }
    }

    candidates.sort((a, b) => b.relevanceScore - a.relevanceScore);
    const selectedChunks = candidates.slice(0, topK);

    if (selectedChunks.length === 0) {
      return {
        hasGroundedContext: false,
        retrievedChunks: [],
        assembledContextText: '',
        citedDocumentIds: [],
      };
    }

    const assembled = selectedChunks
      .map(
        (c) =>
          `[Source: "${c.documentTitle}" (${c.sourceOffice}) - Ref: ${c.documentId}#${c.chunkIndex}]\n${c.contentText}`,
      )
      .join('\n\n');

    const citedDocIds = Array.from(new Set(selectedChunks.map((c) => c.documentId)));

    return {
      hasGroundedContext: true,
      retrievedChunks: selectedChunks,
      assembledContextText: assembled,
      citedDocumentIds: citedDocIds,
    };
  }

  /**
   * Cosine similarity combined with exact keyword match weighting
   */
  private calculateSimilarity(
    v1: number[],
    v2: number[],
    queryTerms: string[],
    chunkText: string,
  ): number {
    let dot = 0;
    for (let i = 0; i < Math.min(v1.length, v2.length); i++) {
      dot += (v1[i] ?? 0) * (v2[i] ?? 0);
    }

    const lowerChunk = chunkText.toLowerCase();
    let keywordHits = 0;
    for (const term of queryTerms) {
      if (lowerChunk.includes(term)) {
        keywordHits += 1;
      }
    }

    const keywordBoost = queryTerms.length > 0 ? (keywordHits / queryTerms.length) * 0.5 : 0;
    return Math.min(Number((dot * 0.5 + keywordBoost).toFixed(4)), 1.0);
  }
}
