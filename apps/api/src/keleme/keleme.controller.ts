import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  Req,
  HttpCode,
  HttpStatus,
  Logger,
  HttpException,
} from '@nestjs/common';
import { KnowledgeDocumentService, type CreateKnowledgeDocumentDto } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { QueryClassifierService } from './query-classifier.service.js';
import { KelemeRbacGuard, KelemeCallerContext } from './keleme-rbac.guard.js';
import { RagRetrieverService } from './rag-retriever.service.js';
import { LlmAdapterService } from './llm-adapter.service.js';
import { PiiOutputGuardService } from './pii-output-guard.service.js';
import { PrismaService } from '../database/prisma.service.js';

export interface KelemeQueryDto {
  prompt: string;
}

@Controller('keleme')
export class KelemeController {
  private readonly logger = new Logger(KelemeController.name);

  // Per-user / IP in-memory rate limiter (SC-34)
  private readonly rateLimits = new Map<string, { count: number; windowStart: number }>();
  private readonly MAX_QUERIES_PER_WINDOW = 15; // 15 queries
  private readonly WINDOW_DURATION_MS = 60 * 1000; // 1 minute

  constructor(
    private readonly docService: KnowledgeDocumentService,
    private readonly chunker: KnowledgeChunkerService,
    private readonly queryClassifier: QueryClassifierService,
    private readonly ragRetriever: RagRetrieverService,
    private readonly llmAdapter: LlmAdapterService,
    private readonly piiGuard: PiiOutputGuardService,
    private readonly prisma: PrismaService
  ) {}

  /**
   * Main conversational query endpoint with 5-stage security pipeline (SC-25..SC-28, SC-34)
   */
  @Post('query')
  @HttpCode(HttpStatus.OK)
  @UseGuards(KelemeRbacGuard)
  async handleQuery(@Body() dto: KelemeQueryDto, @Req() req: any) {
    const callerContext: KelemeCallerContext = req.kelemeContext;
    const classification = req.kelemeClassification;
    const prompt = dto.prompt || '';

    // Stage 1: Enforce per-user AI rate limiter (SC-34)
    this.enforceRateLimit(callerContext.userId || req.ip || 'anonymous');

    // Stage 2: RAG Retrieval from approved knowledge base (SC-26, SC-27)
    const ragResult = await this.ragRetriever.retrieveGroundedContext(prompt, callerContext);

    // Stage 3: LLM generation with citations or ERR-13 office escalation (INT-11, ERR-13)
    const rawGeneration = await this.llmAdapter.generateResponse({
      prompt,
      ragResult,
      callerContext,
    });

    // Stage 4: PII Output Leak Guard (SC-28)
    const piiResult = this.piiGuard.sanitizeOutput(rawGeneration.answerText, callerContext);

    // Stage 5: Immutable logging into AiInteractionLog (SC-21)
    const outcome = rawGeneration.isEscalatedToOffice
      ? 'EscalatedUnconfirmed'
      : piiResult.piiDetected
      ? 'OutputBlocked'
      : 'Answered';

    await this.logInteraction({
      callerUserId: callerContext.userId,
      queryClassification: classification.classification,
      outcome,
      citedDocIds: rawGeneration.citedDocumentIds,
      redactedSummary: piiResult.auditSummary,
    });

    return {
      answer: piiResult.sanitizedText,
      classification: classification.classification,
      isEscalated: rawGeneration.isEscalatedToOffice,
      escalationOffice: rawGeneration.escalationOffice || null,
      citations: rawGeneration.citedDocumentIds,
      confidence: rawGeneration.confidenceScore,
      piiRedacted: piiResult.piiDetected,
    };
  }

  /**
   * List approved knowledge documents
   */
  @Get('documents')
  async listDocuments() {
    return this.docService.listApprovedDocuments();
  }

  /**
   * Create knowledge document draft
   */
  @Post('documents')
  async createDocument(@Body() dto: CreateKnowledgeDocumentDto) {
    return this.docService.createDocument(dto);
  }

  /**
   * Approve knowledge document and chunk for RAG (SC-26)
   */
  @Post('documents/:id/approve')
  async approveDocument(@Param('id') id: string, @Body() body: { approvedByUserId: string }) {
    const doc = await this.docService.approveDocument(id, body.approvedByUserId);
    if (doc.rawContent) {
      await this.chunker.chunkDocument(doc.id, doc.rawContent, doc.audienceScope);
    }
    return doc;
  }

  /**
   * Enforce Rate Limiter (SC-34)
   */
  private enforceRateLimit(clientKey: string): void {
    const now = Date.now();
    const entry = this.rateLimits.get(clientKey);

    if (!entry || now - entry.windowStart > this.WINDOW_DURATION_MS) {
      this.rateLimits.set(clientKey, { count: 1, windowStart: now });
      return;
    }

    if (entry.count >= this.MAX_QUERIES_PER_WINDOW) {
      this.logger.warn(`AI rate limit exceeded for key: ${clientKey} (SC-34)`);
      throw new HttpException('AI query rate limit exceeded. Please wait a minute before querying again.', HttpStatus.TOO_MANY_REQUESTS);
    }

    entry.count += 1;
  }

  /**
   * Log AI interaction into database or log stream
   */
  private async logInteraction(data: {
    callerUserId?: string;
    queryClassification: string;
    outcome: string;
    citedDocIds: string[];
    redactedSummary: string;
  }): Promise<void> {
    try {
      await this.prisma.aiInteractionLog.create({
        data: {
          callerUserId: data.callerUserId,
          queryClassification: data.queryClassification,
          outcome: data.outcome,
          citedDocIdsJson: data.citedDocIds as any,
          redactedSummary: data.redactedSummary,
        },
      });
    } catch {
      this.logger.log(
        `AI Interaction Logged: [${data.queryClassification}] -> ${data.outcome} (${data.redactedSummary})`
      );
    }
  }
}
