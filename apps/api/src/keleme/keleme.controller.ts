import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  HttpCode,
  HttpStatus,
  Logger,
  HttpException,
  BadRequestException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { KnowledgeDocumentService, type CreateKnowledgeDocumentDto } from './knowledge-document.service.js';
import { KnowledgeChunkerService } from './knowledge-chunker.service.js';
import { QueryClassifierService } from './query-classifier.service.js';
import { KelemeRbacGuard, type KelemeCallerContext } from './keleme-rbac.guard.js';
import { RagRetrieverService } from './rag-retriever.service.js';
import { LlmAdapterService, KelemeProviderUnavailableException } from './llm-adapter.service.js';
import { PiiOutputGuardService } from './pii-output-guard.service.js';
import { KelemeContextResolverService, type KelemeCredentials } from './keleme-context-resolver.service.js';
import { KelemeConversationService } from './keleme-conversation.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { SystemConfigService } from '../config/system-config.service.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { RequireActor, CurrentSession } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';

export interface KelemeQueryDto {
  prompt?: string;
  query?: string;
  conversationId?: string;
}

export interface RetrievalTestDto {
  query: string;
  audienceScope?: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
  topK?: number;
  minScoreThreshold?: number;
}

export interface UpdateKelemeConfigDto {
  enabled?: boolean;
  provider?: 'local_ollama' | 'google_gemini' | 'openai_compatible';
  model?: string;
  localEndpoint?: string;
  openaiBaseUrl?: string;
  retentionDays?: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Controller('keleme')
export class KelemeController {
  private readonly logger = new Logger(KelemeController.name);

  // Per-user / IP in-memory rate limiter (SC-34)
  private readonly rateLimits = new Map<string, { count: number; windowStart: number }>();
  private readonly MAX_QUERIES_PER_WINDOW = 15;
  private readonly WINDOW_DURATION_MS = 60 * 1000;

  constructor(
    private readonly docService: KnowledgeDocumentService,
    private readonly chunker: KnowledgeChunkerService,
    private readonly queryClassifier: QueryClassifierService,
    private readonly ragRetriever: RagRetrieverService,
    private readonly llmAdapter: LlmAdapterService,
    private readonly piiGuard: PiiOutputGuardService,
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditLogService,
    @Optional() private readonly contextResolver?: KelemeContextResolverService,
    @Optional() private readonly conversationService?: KelemeConversationService,
    @Optional() private readonly systemConfig?: SystemConfigService,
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
    const credentials: KelemeCredentials | undefined = req.kelemeCredentials;
    const prompt = (dto.prompt ?? dto.query ?? '').trim();

    if (!prompt) {
      throw new BadRequestException('Please enter a question for Keleme.');
    }

    // Stage 1: Enforce per-user AI rate limiter (SC-34)
    this.enforceRateLimit(callerContext.userId || req.ip || 'anonymous');

    // Stage 2: Strict Read-Only Safety & Privacy Gates (Section F, SC-25, SC-27)
    const mutationBlock = this.queryClassifier.detectForbiddenActionOrBypass(prompt);
    if (mutationBlock.blocked) {
      const persisted = await this.tryAppendTurn(callerContext, dto.conversationId, {
        prompt,
        answerText: mutationBlock.message!,
        citedSources: [],
        isEscalated: false,
        escalationOffice: mutationBlock.escalationOffice,
        providerMode: 'err13_escalation',
        confidenceScore: 0,
        classification: classification.classification,
        piiRedacted: false,
      });

      await this.logInteraction({
        callerUserId: this.safeUuid(callerContext.userId),
        actorCode: String(callerContext.actorCode),
        conversationId: persisted?.conversationId,
        queryClassification: classification.classification,
        outcome: mutationBlock.outcome || 'RefusedMutation',
        errorCode: mutationBlock.reasonCode,
        citedDocIds: [],
        redactedSummary: `Blocked read-only boundary violation (${mutationBlock.reasonCode})`,
      });

      return {
        answer: mutationBlock.message!,
        answerText: mutationBlock.message!,
        conversationId: persisted?.conversationId ?? null,
        messageId: persisted?.assistantMessageId ?? null,
        classification: classification.classification,
        actorScope: callerContext.actorCode,
        isEscalated: false,
        isEscalatedToOffice: false,
        escalationOffice: mutationBlock.escalationOffice || null,
        isRefused: true,
        refusedReasonCode: mutationBlock.reasonCode,
        citations: [],
        citedDocumentIds: [],
        citedSources: [],
        confidence: 0,
        confidenceScore: 0,
        piiRedacted: false,
        piiDetected: false,
        providerMode: 'safety_refusal',
      };
    }

    const privacyBlock = this.queryClassifier.detectCrossPartyPrivacyViolation(prompt, callerContext);
    if (privacyBlock.blocked) {
      const persisted = await this.tryAppendTurn(callerContext, dto.conversationId, {
        prompt,
        answerText: privacyBlock.message!,
        citedSources: [],
        isEscalated: false,
        providerMode: 'safety_refusal',
        confidenceScore: 0,
        classification: 'Personal',
        piiRedacted: false,
      });

      await this.logInteraction({
        callerUserId: this.safeUuid(callerContext.userId),
        actorCode: String(callerContext.actorCode),
        conversationId: persisted?.conversationId,
        queryClassification: 'Personal',
        outcome: 'RefusedUnauthorised',
        errorCode: privacyBlock.reasonCode,
        citedDocIds: [],
        redactedSummary: `Blocked cross-party privacy inquiry without disclosure (${privacyBlock.reasonCode})`,
      });

      return {
        answer: privacyBlock.message!,
        answerText: privacyBlock.message!,
        conversationId: persisted?.conversationId ?? null,
        messageId: persisted?.assistantMessageId ?? null,
        classification: 'Personal',
        actorScope: callerContext.actorCode,
        isEscalated: false,
        isEscalatedToOffice: false,
        escalationOffice: null,
        isRefused: true,
        refusedReasonCode: privacyBlock.reasonCode,
        citations: [],
        citedDocumentIds: [],
        citedSources: [],
        confidence: 0,
        confidenceScore: 0,
        piiRedacted: false,
        piiDetected: false,
        providerMode: 'safety_refusal',
      };
    }

    // Stage 3: Load owner-scoped conversation history (if authenticated), RAG chunks & Authorized Backend API Context
    const recentHistory =
      callerContext.userId && !callerContext.isAnonymous && dto.conversationId && this.conversationService
        ? await this.conversationService.getRecentTurnsForOwner(dto.conversationId, callerContext.userId, 6)
        : [];

    const [ragResult, authorizedApiContext] = await Promise.all([
      this.ragRetriever.retrieveGroundedContext(prompt, callerContext),
      this.contextResolver
        ? this.contextResolver.resolveAuthorizedApiContext(prompt, callerContext, credentials)
        : Promise.resolve({ hasData: false, contextText: '', sources: [] }),
    ]);

    const navigationContext = this.contextResolver
      ? this.contextResolver.getPermittedNavigationGuide(prompt, callerContext)
      : '';

    // Stage 4: Real LLM Synthesis grounded strictly in RAG + Authorized Backend APIs (or ERR-13 escalation)
    let rawGeneration;
    try {
      rawGeneration = await this.llmAdapter.generateResponse({
        prompt,
        ragResult,
        callerContext,
        authorizedApiContext,
        navigationContext,
        conversationHistory: recentHistory,
      });
    } catch (err: any) {
      const providerErr = err instanceof KelemeProviderUnavailableException ? err : null;
      await this.logInteraction({
        callerUserId: this.safeUuid(callerContext.userId),
        actorCode: String(callerContext.actorCode),
        conversationId: this.safeUuid(dto.conversationId),
        queryClassification: classification.classification,
        outcome: 'ProviderUnavailable',
        providerName: providerErr?.provider,
        modelName: providerErr?.model,
        errorCode: providerErr?.kelemeErrorCode || 'KELEME_PROVIDER_ERROR',
        errorDetail: err?.message?.slice(0, 500) || 'AI provider error',
        citedDocIds: [],
        redactedSummary: `AI provider unavailable: ${providerErr?.kelemeErrorCode || err?.message || 'error'}`,
      });
      throw err;
    }

    // Stage 5: PII Output Leak Guard (SC-28)
    const piiResult = this.piiGuard.sanitizeOutput(rawGeneration.answerText, callerContext);

    const outcome = rawGeneration.isEscalatedToOffice
      ? 'EscalatedUnconfirmed'
      : piiResult.piiDetected
        ? 'OutputBlocked'
        : 'Answered';

    const finalSources = rawGeneration.citedSources ?? [
      ...(ragResult.retrievedChunks ?? []).map((c) => ({
        documentId: c.documentId,
        documentTitle: c.documentTitle,
        sourceOffice: c.sourceOffice,
        chunkIndex: c.chunkIndex,
        relevanceScore: c.relevanceScore,
        kind: 'knowledge_document' as const,
      })),
      ...(authorizedApiContext.sources ?? []),
    ];

    // Stage 6: Persist sanitized turn for authenticated users according to retention policy
    const persisted = await this.tryAppendTurn(callerContext, dto.conversationId, {
      prompt,
      answerText: piiResult.sanitizedText,
      citedSources: finalSources,
      isEscalated: rawGeneration.isEscalatedToOffice,
      escalationOffice: rawGeneration.escalationOffice,
      providerMode: rawGeneration.providerMode,
      confidenceScore: rawGeneration.confidenceScore,
      classification: classification.classification,
      piiRedacted: piiResult.piiDetected,
    });

    // Stage 7: Immutable telemetry log in AiInteractionLog (SC-21, SC-28)
    await this.logInteraction({
      callerUserId: this.safeUuid(callerContext.userId),
      actorCode: String(callerContext.actorCode),
      conversationId: persisted?.conversationId,
      queryClassification: classification.classification,
      outcome,
      providerName: rawGeneration.providerName,
      modelName: rawGeneration.modelName,
      latencyMs: rawGeneration.latencyMs,
      citedDocIds: rawGeneration.citedDocumentIds,
      redactedSummary: piiResult.auditSummary,
    });

    return {
      answer: piiResult.sanitizedText,
      answerText: piiResult.sanitizedText,
      conversationId: persisted?.conversationId ?? null,
      messageId: persisted?.assistantMessageId ?? null,
      classification: classification.classification,
      actorScope: callerContext.actorCode,
      isEscalated: rawGeneration.isEscalatedToOffice,
      isEscalatedToOffice: rawGeneration.isEscalatedToOffice,
      escalationOffice: rawGeneration.escalationOffice || null,
      isRefused: false,
      citations: rawGeneration.citedDocumentIds,
      citedDocumentIds: rawGeneration.citedDocumentIds,
      citedSources: finalSources,
      confidence: rawGeneration.confidenceScore,
      confidenceScore: rawGeneration.confidenceScore,
      piiRedacted: piiResult.piiDetected,
      piiDetected: piiResult.piiDetected,
      providerMode: rawGeneration.providerMode ?? 'extractive_rag',
      providerName: rawGeneration.providerName ?? null,
      modelName: rawGeneration.modelName ?? null,
      latencyMs: rawGeneration.latencyMs ?? null,
    };
  }

  // ===========================================================================
  // Conversation History & Feedback (Owner-Only Authenticated Access)
  // ===========================================================================

  @Get('conversations')
  @UseGuards(SmisAuthzGuard)
  async listConversations(@CurrentSession() session: SmisSession) {
    if (!this.conversationService) return [];
    return this.conversationService.listConversationsForOwner(session.userId);
  }

  @Post('conversations')
  @UseGuards(SmisAuthzGuard)
  async createConversation(
    @Body() body: { title?: string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.conversationService) {
      throw new NotFoundException('Conversation storage is unavailable.');
    }
    return this.conversationService.createConversation(session.userId, session.actorCode, body?.title);
  }

  @Get('conversations/:id')
  @UseGuards(SmisAuthzGuard)
  async getConversation(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    if (!this.conversationService) {
      throw new NotFoundException('Conversation not found.');
    }
    return this.conversationService.getConversationForOwner(id, session.userId);
  }

  @Delete('conversations/:id')
  @UseGuards(SmisAuthzGuard)
  async deleteConversation(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    if (!this.conversationService) {
      throw new NotFoundException('Conversation not found.');
    }
    const res = await this.conversationService.deleteConversationForOwner(id, session.userId);
    if (this.audit) {
      await this.audit.log({
        entityType: 'KelemeConversation',
        entityId: id,
        eventCategory: 'AI_PRIVACY',
        action: 'KELEME_CONVERSATION_DELETED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
      });
    }
    return res;
  }

  @Post('messages/:id/feedback')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SmisAuthzGuard)
  async submitFeedback(
    @Param('id') id: string,
    @Body() body: { rating?: string; comment?: string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.conversationService) {
      throw new NotFoundException('Message not found.');
    }
    const rating = body?.rating === 'helpful' || body?.rating === 'not_helpful' ? body.rating : null;
    if (!rating) {
      throw new BadRequestException("Feedback rating must be 'helpful' or 'not_helpful'.");
    }
    return this.conversationService.submitMessageFeedback(id, session.userId, rating, body?.comment);
  }

  // ===========================================================================
  // Knowledge Documents, Chunks, Indexing & Retrieval Testing
  // ===========================================================================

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

  @Get('documents/manage')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async listAllDocumentsForGovernance() {
    return this.docService.listAllDocuments();
  }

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

  @Put('documents/:id')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async updateDocument(
    @Param('id') id: string,
    @Body() dto: Partial<CreateKnowledgeDocumentDto>,
    @CurrentSession() session?: SmisSession,
  ) {
    const updated = await this.docService.updateDocument(id, dto);
    if (updated.approvalStatus === 'Approved' && updated.rawContent) {
      await this.chunker.chunkDocument(updated.id, updated.rawContent, updated.audienceScope);
    }

    if (this.audit && session) {
      await this.audit.log({
        entityType: 'AiKnowledgeDocument',
        entityId: updated.id,
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_DOC_UPDATED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: {
          title: updated.title,
          audienceScope: updated.audienceScope,
          versionNo: updated.versionNo,
          approvalStatus: updated.approvalStatus,
        },
      });
    }

    return updated;
  }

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

  @Get('documents/:id/chunks')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async getDocumentChunks(@Param('id') id: string) {
    const doc = await this.docService.getDocumentById(id);
    if (!doc) {
      throw new NotFoundException(`Knowledge document not found: ${id}`);
    }
    const chunks = await this.chunker.getChunksForDocument(id);
    return {
      documentId: doc.id,
      title: doc.title,
      approvalStatus: doc.approvalStatus,
      chunkCount: chunks.length,
      chunks: chunks.map((c) => ({
        id: c.id,
        documentId: c.documentId,
        chunkIndex: c.chunkIndex,
        audienceScope: c.audienceScope,
        contentText: c.contentText,
        charLength: c.contentText.length,
      })),
    };
  }

  @Post('documents/:id/reindex')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async reindexDocument(@Param('id') id: string, @CurrentSession() session?: SmisSession) {
    const doc = await this.docService.getDocumentById(id);
    if (!doc) {
      throw new NotFoundException(`Knowledge document not found: ${id}`);
    }
    if (doc.approvalStatus !== 'Approved') {
      throw new BadRequestException('Only Approved knowledge documents may be indexed for RAG retrieval (SC-26).');
    }
    if (!doc.rawContent) {
      throw new BadRequestException('Document has no rawContent available to re-index.');
    }
    const chunks = await this.chunker.chunkDocument(doc.id, doc.rawContent, doc.audienceScope);

    if (this.audit && session) {
      await this.audit.log({
        entityType: 'AiKnowledgeDocument',
        entityId: doc.id,
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_DOC_REINDEXED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: { chunkCount: chunks.length },
      });
    }

    return {
      documentId: doc.id,
      chunkCount: chunks.length,
      indexedAt: new Date().toISOString(),
    };
  }

  @Post('retrieval-test')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async testRetrieval(@Body() dto: RetrievalTestDto) {
    const query = (dto?.query || '').trim();
    if (!query) {
      throw new BadRequestException('Retrieval test query is required.');
    }

    const scopeMap: Record<string, string[]> = {
      Public: ['Public', 'All'],
      All: ['Public', 'Student', 'Parent', 'Staff', 'All'],
      Student: ['Public', 'Student', 'All'],
      Parent: ['Public', 'Parent', 'All'],
      Staff: ['Public', 'Staff', 'All'],
    };
    const requestedScope = dto.audienceScope && scopeMap[dto.audienceScope] ? dto.audienceScope : 'All';

    const simulatedContext: KelemeCallerContext = {
      actorCode: requestedScope === 'Public' ? 'ACT-PUBLIC' : ActorCode.ACT_03,
      roles: requestedScope === 'Staff' || requestedScope === 'All' ? [ActorCode.ACT_03] : [],
      allowedScopes: scopeMap[requestedScope]!,
      isAnonymous: requestedScope === 'Public',
    };

    const topK = Math.min(Math.max(Number(dto.topK) || 5, 1), 10);
    const threshold =
      typeof dto.minScoreThreshold === 'number' && dto.minScoreThreshold >= 0 && dto.minScoreThreshold <= 1
        ? dto.minScoreThreshold
        : 0.15;

    const ragResult = await this.ragRetriever.retrieveGroundedContext(query, simulatedContext, topK, threshold);
    return {
      query,
      audienceScope: requestedScope,
      hasGroundedContext: ragResult.hasGroundedContext,
      matchedCount: ragResult.retrievedChunks.length,
      chunks: ragResult.retrievedChunks,
    };
  }

  // ===========================================================================
  // Governance Monitoring, Error Telemetry, Feedback & Provider Configuration
  // ===========================================================================

  @Get('monitoring')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async getMonitoring(@Query('limit') limit?: string) {
    if (!this.conversationService) {
      return {
        summary: {
          totalQueries: 0,
          answered: 0,
          escalated: 0,
          refused: 0,
          blockedPii: 0,
          providerErrors: 0,
          avgLatencyMs: 0,
        },
        logs: [],
      };
    }
    return this.conversationService.getMonitoringOverview(Number(limit) || 50);
  }

  @Get('feedback')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async getFeedbackReview(@Query('limit') limit?: string) {
    if (!this.conversationService) {
      return { summary: { total: 0, helpful: 0, notHelpful: 0 }, items: [] };
    }
    return this.conversationService.getFeedbackReview(Number(limit) || 50);
  }

  @Get('config')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async getAiConfig() {
    const config = await this.llmAdapter.getEffectiveConfig();
    const health = await this.llmAdapter.probeProviderHealth(2000);
    return { config, health };
  }

  @Post('config/probe')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async probeAiProvider() {
    return this.llmAdapter.probeProviderHealth(3000);
  }

  @Put('config')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01)
  async updateAiConfig(@Body() dto: UpdateKelemeConfigDto, @CurrentSession() session: SmisSession) {
    if (!this.systemConfig) {
      throw new BadRequestException('Dynamic configuration service unavailable.');
    }

    const beforeConfig = await this.llmAdapter.getEffectiveConfig();

    if (dto.provider !== undefined) {
      const allowed = ['local_ollama', 'google_gemini', 'openai_compatible'];
      if (!allowed.includes(dto.provider)) {
        throw new BadRequestException(`Invalid AI provider '${dto.provider}'. Permitted: ${allowed.join(', ')}`);
      }
      await this.systemConfig.set('keleme.provider', dto.provider, session.personId, 'Keleme AI provider updated');
    }

    if (dto.enabled !== undefined) {
      await this.systemConfig.set('keleme.enabled', Boolean(dto.enabled), session.personId, 'Keleme AI enabled state updated');
    }

    if (dto.model !== undefined) {
      const cleanModel = dto.model.trim();
      if (!cleanModel) throw new BadRequestException('Model name cannot be empty.');
      await this.systemConfig.set('keleme.model', cleanModel, session.personId, 'Keleme AI model updated');
    }

    if (dto.localEndpoint !== undefined) {
      const cleanEndpoint = dto.localEndpoint.trim();
      try {
        const parsed = new URL(cleanEndpoint);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          throw new Error('Protocol must be http or https');
        }
      } catch {
        throw new BadRequestException('localEndpoint must be a valid http(s) URL.');
      }
      await this.systemConfig.set('keleme.local_endpoint', cleanEndpoint, session.personId, 'Keleme Ollama endpoint updated');
    }

    if (dto.openaiBaseUrl !== undefined && dto.openaiBaseUrl.trim()) {
      const cleanBase = dto.openaiBaseUrl.trim();
      try {
        const parsed = new URL(cleanBase);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          throw new Error('Protocol must be http or https');
        }
      } catch {
        throw new BadRequestException('openaiBaseUrl must be a valid http(s) URL.');
      }
      await this.systemConfig.set('keleme.openai_base_url', cleanBase, session.personId, 'Keleme OpenAI-compatible base URL updated');
    }

    if (dto.retentionDays !== undefined) {
      const days = Math.floor(Number(dto.retentionDays));
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        throw new BadRequestException('retentionDays must be between 1 and 3650.');
      }
      await this.systemConfig.set('keleme.retention_days', days, session.personId, 'Keleme conversation retention policy updated');
    }

    const updatedConfig = await this.llmAdapter.getEffectiveConfig();

    if (this.audit) {
      await this.audit.log({
        entityType: 'SystemConfig',
        entityId: 'keleme',
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_CONFIG_UPDATED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        beforeState: {
          enabled: beforeConfig.enabled,
          provider: beforeConfig.provider,
          model: beforeConfig.model,
          retentionDays: beforeConfig.retentionDays,
        },
        afterState: {
          enabled: updatedConfig.enabled,
          provider: updatedConfig.provider,
          model: updatedConfig.model,
          retentionDays: updatedConfig.retentionDays,
        },
      });
    }

    const health = await this.llmAdapter.probeProviderHealth(2500);
    return { config: updatedConfig, health };
  }

  private safeUuid(val?: string | null): string | undefined {
    return val && UUID_REGEX.test(val) ? val : undefined;
  }

  private async tryAppendTurn(
    callerContext: KelemeCallerContext,
    conversationId: string | undefined,
    params: {
      prompt: string;
      answerText: string;
      citedSources: any[];
      isEscalated: boolean;
      escalationOffice?: string | null;
      providerMode?: string;
      confidenceScore?: number;
      classification?: string;
      piiRedacted: boolean;
    },
  ) {
    if (!this.conversationService || callerContext.isAnonymous || !this.safeUuid(callerContext.userId)) {
      return null;
    }
    try {
      return await this.conversationService.appendTurn({
        ownerUserId: callerContext.userId!,
        actorCode: String(callerContext.actorCode),
        conversationId: this.safeUuid(conversationId),
        userPrompt: params.prompt,
        assistantText: params.answerText,
        citedSources: params.citedSources,
        isEscalated: params.isEscalated,
        escalationOffice: params.escalationOffice,
        providerMode: params.providerMode,
        confidenceScore: params.confidenceScore,
        classification: params.classification,
        piiRedacted: params.piiRedacted,
      });
    } catch (err: any) {
      if (err instanceof NotFoundException) {
        throw err;
      }
      this.logger.warn(`Failed to persist Keleme conversation turn: ${err?.message || err}`);
      return null;
    }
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
      throw new HttpException(
        'AI query rate limit exceeded. Please wait a minute before querying again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    entry.count += 1;
  }

  /**
   * Log AI interaction into database or log stream
   */
  private async logInteraction(data: {
    callerUserId?: string;
    actorCode?: string;
    conversationId?: string;
    queryClassification: string;
    outcome: string;
    providerName?: string;
    modelName?: string;
    latencyMs?: number;
    errorCode?: string;
    errorDetail?: string;
    citedDocIds: string[];
    redactedSummary: string;
  }): Promise<void> {
    try {
      await this.prisma.aiInteractionLog.create({
        data: {
          callerUserId: data.callerUserId,
          actorCode: data.actorCode,
          conversationId: data.conversationId,
          queryClassification: data.queryClassification,
          outcome: data.outcome,
          providerName: data.providerName,
          modelName: data.modelName,
          latencyMs: data.latencyMs,
          errorCode: data.errorCode,
          errorDetail: data.errorDetail,
          citedDocIdsJson: data.citedDocIds as any,
          redactedSummary: data.redactedSummary,
        },
      });
    } catch {
      this.logger.log(
        `AI Interaction Logged: [${data.queryClassification}] -> ${data.outcome} (${data.redactedSummary})`,
      );
    }
  }
}
