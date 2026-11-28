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
  Optional,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { KnowledgeDocumentService, type CreateKnowledgeDocumentDto } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { QueryClassifierService } from './query-classifier.service.js';
import { KelemeRbacGuard, KelemeCallerContext } from './keleme-rbac.guard.js';
import { RagRetrieverService } from './rag-retriever.service.js';
import { LlmAdapterService } from './llm-adapter.service.js';
import { PiiOutputGuardService } from './pii-output-guard.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { RequireActor, CurrentSession } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';

export interface KelemeQueryDto {
  prompt: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditLogService,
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
      callerUserId: callerContext.userId && UUID_REGEX.test(callerContext.userId) ? callerContext.userId : undefined,
      queryClassification: classification.classification,
      outcome,
      citedDocIds: rawGeneration.citedDocumentIds,
      redactedSummary: piiResult.auditSummary,
    });

    return {
      answer: piiResult.sanitizedText,
      answerText: piiResult.sanitizedText,
      classification: classification.classification,
      actorScope: callerContext.actorCode,
      isEscalated: rawGeneration.isEscalatedToOffice,
      isEscalatedToOffice: rawGeneration.isEscalatedToOffice,
      escalationOffice: rawGeneration.escalationOffice || null,
      citations: rawGeneration.citedDocumentIds,
      citedDocumentIds: rawGeneration.citedDocumentIds,
      citedSources: (ragResult.retrievedChunks ?? []).map((c) => ({
        documentId: c.documentId,
        documentTitle: c.documentTitle,
        sourceOffice: c.sourceOffice,
        chunkIndex: c.chunkIndex,
      })),
      confidence: rawGeneration.confidenceScore,
      confidenceScore: rawGeneration.confidenceScore,
      piiRedacted: piiResult.piiDetected,
      piiDetected: piiResult.piiDetected,
      providerMode: rawGeneration.providerMode ?? 'extractive_rag',
    };
  }

  /**
   * List approved knowledge documents scoped to caller's authorized audience
   */
  @Get('documents')
  @UseGuards(KelemeRbacGuard)
  async listDocuments(@Req() req: any) {
    const callerContext: KelemeCallerContext = req.kelemeContext ?? {
      actorCode: 'ACT-PUBLIC',
      allowedScopes: ['Public', 'All'],
      isAnonymous: true,
    };
    return this.docService.listApprovedDocuments(callerContext.allowedScopes);
  }

  /**
   * List all knowledge documents (Draft, Approved, Retired) for governance management
   */
  @Get('documents/manage')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async listAllDocumentsForGovernance() {
    return this.docService.listAllDocuments();
  }

  /**
   * Create knowledge document draft (Director / SuperAdmin governance only)
   */
  @Post('documents')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async createDocument(
    @Body() dto: CreateKnowledgeDocumentDto,
    @CurrentSession() session?: SmisSession,
  ) {
    const created = await this.docService.createDocument({
      ...dto,
      createdByUserId: session?.userId,
    });

    if (this.audit && session) {
      await this.audit.log({
        entityType: 'AiKnowledgeDocument',
        entityId: created.id,
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_DOC_CREATED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: {
          title: created.title,
          sourceOffice: created.sourceOffice,
          audienceScope: created.audienceScope,
          approvalStatus: created.approvalStatus,
        },
      });
    }

    return created;
  }

  /**
   * Approve knowledge document and chunk for RAG (SC-26, Director / SuperAdmin only)
   */
  @Post('documents/:id/approve')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async approveDocument(
    @Param('id') id: string,
    @Body() body: { approvedByUserId?: string },
    @CurrentSession() session?: SmisSession,
  ) {
    const approverId = session?.userId ?? body?.approvedByUserId ?? 'system';
    const doc = await this.docService.approveDocument(id, approverId);
    if (doc.rawContent) {
      await this.chunker.chunkDocument(doc.id, doc.rawContent, doc.audienceScope);
    }

    if (this.audit && session) {
      await this.audit.log({
        entityType: 'AiKnowledgeDocument',
        entityId: doc.id,
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_DOC_APPROVED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: {
          title: doc.title,
          audienceScope: doc.audienceScope,
          approvalStatus: doc.approvalStatus,
        },
      });
    }

    return doc;
  }

  /**
   * Retire outdated knowledge document and purge its RAG chunks (SC-26)
   */
  @Post('documents/:id/retire')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async retireDocument(
    @Param('id') id: string,
    @CurrentSession() session?: SmisSession,
  ) {
    const doc = await this.docService.retireDocument(id);
    if (typeof (this.prisma as any)?.knowledgeChunk?.deleteMany === 'function') {
      await this.prisma.knowledgeChunk.deleteMany({ where: { documentId: id } });
    }

    if (this.audit && session) {
      await this.audit.log({
        entityType: 'AiKnowledgeDocument',
        entityId: doc.id,
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_DOC_RETIRED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: {
          title: doc.title,
          approvalStatus: doc.approvalStatus,
        },
      });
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
