import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  Logger,
  HttpException,
  BadRequestException,
  NotFoundException,
  Optional,
  Inject,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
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
import { KelemeAgentService, KelemeRequestAbortedError, type KelemeStreamEvent } from './keleme-agent.service.js';
import { KelemeToolRegistryService } from './keleme-tool-registry.service.js';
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
  history?: Array<{ sender?: 'user' | 'keleme'; content?: string }>;
  /** Replace the conversation's last answer instead of adding a new turn (Regenerate). */
  regenerate?: boolean;
}

/** Longest prompt accepted (matches the chat box limit). */
const MAX_PROMPT_CHARS = 8000;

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

  @Optional()
  @Inject(KelemeAgentService)
  private readonly agentService?: KelemeAgentService;

  @Optional()
  @Inject(KelemeToolRegistryService)
  private readonly toolRegistry?: KelemeToolRegistryService;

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
    @Optional() agentService?: KelemeAgentService,
    @Optional() toolRegistry?: KelemeToolRegistryService,
  ) {
    if (agentService) this.agentService = agentService;
    if (toolRegistry) this.toolRegistry = toolRegistry;
  }

  /**
   * List backend tools currently permitted for the signed-in caller session.
   */
  @Get('tools')
  @UseGuards(KelemeRbacGuard)
  async listPermittedTools(@Req() req: any) {
    const callerContext: KelemeCallerContext = req.kelemeContext;
    if (!this.toolRegistry) return { actorCode: callerContext.actorCode, tools: [] };
    return {
      actorCode: callerContext.actorCode,
      tools: this.toolRegistry.listPermittedTools(callerContext).map((t) => ({
        name: t.name,
        category: t.category,
        mode: t.mode,
        requiresConfirmation: Boolean(t.requiresConfirmation),
        description: t.description,
      })),
    };
  }

  /**
   * Main conversational query endpoint with safety, RAG, live tool-calling agent, and PII guard (SC-25..SC-28, SC-34)
   */
  @Post('query')
  @HttpCode(HttpStatus.OK)
  @UseGuards(KelemeRbacGuard)
  async handleQuery(@Body() dto: KelemeQueryDto, @Req() req: any) {
    return this.executeQueryPipeline(dto, req);
  }

  /**
   * Progressive Server-Sent Events (SSE) query endpoint streaming tool status, text chunks, and verified sources.
   */
  @Post('query/stream')
  @HttpCode(HttpStatus.OK)
  @UseGuards(KelemeRbacGuard)
  async streamQuery(@Body() dto: KelemeQueryDto, @Req() req: any, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const writeEvent = (payload: Record<string, unknown>) => {
      if (res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    // Stop the provider request as soon as the user presses Stop or closes the page.
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });

    // Text is masked by the PII guard *before* it is streamed: a short tail is held back so a
    // phone number or ID split across two chunks is never sent unmasked.
    const callerContext: KelemeCallerContext | undefined = req.kelemeContext;
    const masker = this.createStreamingMasker(callerContext, (text) => writeEvent({ type: 'delta', text }));
    const onEvent = (ev: KelemeStreamEvent) => {
      if (ev.type === 'delta') masker.push(String((ev as any).text ?? ''));
      else writeEvent(ev as unknown as Record<string, unknown>);
    };

    try {
      const finalPayload = await this.executeQueryPipeline(dto, req, onEvent, abort.signal);
      masker.flush();
      writeEvent({ type: 'done', payload: finalPayload });
    } catch (err: any) {
      if (err instanceof KelemeRequestAbortedError || abort.signal.aborted) {
        return; // the caller is gone; nothing to send
      }
      const providerErr = err instanceof KelemeProviderUnavailableException ? err : null;
      writeEvent({
        type: 'error',
        code: providerErr?.kelemeErrorCode || (err instanceof HttpException ? `HTTP_${err.getStatus()}` : 'KELEME_STREAM_ERROR'),
        message: err?.message || 'Keleme stream interrupted.',
        missingEnvVars: providerErr?.missingEnvVars ?? [],
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }

  /**
   * Masks streamed text with the same PII guard as the final answer. Emits only the part of the
   * masked text that can no longer change: everything up to a word break at least 48 characters
   * before the end, and never a break that sits between two digits.
   */
  private createStreamingMasker(callerContext: KelemeCallerContext | undefined, emit: (text: string) => void) {
    let raw = '';
    let emitted = '';
    const HOLD_BACK = 48;
    const mask = (text: string) =>
      callerContext ? this.piiGuard.sanitizeOutput(text, callerContext).sanitizedText : this.piiGuard.sanitizeForStorage(text).sanitizedText;
    const emitUpTo = (cut: number) => {
      const masked = mask(raw.slice(0, cut));
      if (masked.length > emitted.length && masked.startsWith(emitted)) {
        emit(masked.slice(emitted.length));
        emitted = masked;
      }
    };
    return {
      push(text: string) {
        if (!text) return;
        raw += text;
        let cut = raw.length - HOLD_BACK;
        while (cut > 0) {
          const ch = raw[cut]!;
          if (/\s/.test(ch) && !(/[0-9+]/.test(raw[cut - 1] ?? '') && /[0-9]/.test(raw[cut + 1] ?? ''))) break;
          cut--;
        }
        if (cut > 0) emitUpTo(cut);
      },
      flush() {
        if (raw.length > 0) emitUpTo(raw.length);
      },
    };
  }

  private async executeQueryPipeline(
    dto: KelemeQueryDto,
    req: any,
    onStream?: (ev: KelemeStreamEvent) => void,
    signal?: AbortSignal,
  ) {
    const callerContext: KelemeCallerContext = req.kelemeContext;
    const classification = req.kelemeClassification;
    const credentials: KelemeCredentials | undefined = req.kelemeCredentials;
    const correlationId = randomUUID();
    const prompt = (dto.prompt ?? dto.query ?? '').trim();

    if (!prompt) {
      throw new BadRequestException('Please enter a question for Keleme.');
    }
    if (prompt.length > MAX_PROMPT_CHARS) {
      throw new BadRequestException(`Your message is too long (${prompt.length} characters). Keep it under ${MAX_PROMPT_CHARS}.`);
    }

    // Stage 1: Enforce per-user AI rate limiter (SC-34)
    this.enforceRateLimit(callerContext.userId || req.ip || 'anonymous');

    // Stage 2: Strict Read-Only Safety & Privacy Gates (Section F, SC-25, SC-27)
    const mutationBlock = this.queryClassifier.detectForbiddenActionOrBypass(prompt);
    if (mutationBlock.blocked) {
      onStream?.({ type: 'delta', text: mutationBlock.message! });
      const persisted = await this.tryAppendTurn(callerContext, dto.conversationId, {
        replaceLastTurn: Boolean(dto.regenerate),
        prompt,
        answerText: mutationBlock.message!,
        citedSources: [],
        isEscalated: false,
        escalationOffice: mutationBlock.escalationOffice,
        providerMode: 'safety_refusal',
        confidenceScore: 0,
        classification: classification.classification,
        piiRedacted: false,
      });

      await this.logInteraction({
        callerUserId: this.safeUuid(callerContext.userId),
        actorCode: String(callerContext.actorCode),
        conversationId: persisted?.conversationId,
        correlationId,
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
        toolsUsed: [],
        unresolvedNotices: [],
        confidence: 0,
        confidenceScore: 0,
        piiRedacted: false,
        piiDetected: false,
        providerMode: 'safety_refusal',
      };
    }

    const privacyBlock = this.queryClassifier.detectCrossPartyPrivacyViolation(prompt, callerContext);
    if (privacyBlock.blocked) {
      onStream?.({ type: 'delta', text: privacyBlock.message! });
      const persisted = await this.tryAppendTurn(callerContext, dto.conversationId, {
        replaceLastTurn: Boolean(dto.regenerate),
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
        correlationId,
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
        toolsUsed: [],
        unresolvedNotices: [],
        confidence: 0,
        confidenceScore: 0,
        piiRedacted: false,
        piiDetected: false,
        providerMode: 'safety_refusal',
      };
    }

    // Stage 3: Load owner-scoped conversation history (authenticated DB history, or sanitized short client turns for guest sessions)
    const dbHistory =
      callerContext.userId && !callerContext.isAnonymous && dto.conversationId && this.conversationService
        ? await this.conversationService.getRecentTurnsForOwner(dto.conversationId, callerContext.userId, 16)
        : [];
    if (dto.regenerate && dbHistory.length >= 2 && dbHistory[dbHistory.length - 1]!.sender === 'keleme' && dbHistory[dbHistory.length - 2]!.sender === 'user') {
      dbHistory.splice(-2, 2);
    }
    const guestHistory =
      callerContext.isAnonymous && Array.isArray(dto.history)
        ? dto.history
            .filter(
              (t): t is { sender: 'user' | 'keleme'; content: string } =>
                Boolean(t) &&
                (t.sender === 'user' || t.sender === 'keleme') &&
                typeof t.content === 'string' &&
                t.content.trim().length > 0,
            )
            .slice(-14)
            .map((t) => ({
              sender: t.sender,
              content: t.content.slice(0, 6000),
            }))
        : [];
    const recentHistory = dbHistory.length > 0 ? dbHistory : guestHistory;

    // Stage 4: Run intelligent multi-tool + RAG Agent Orchestrator (or legacy single-shot adapter in isolated 7-arg unit tests)
    let rawGeneration: any;
    let ragResultFallback: any = null;
    let apiContextFallback: any = null;

    try {
      if (this.agentService) {
        rawGeneration = await this.agentService.orchestrate(
          {
            prompt,
            callerContext,
            credentials,
            conversationHistory: recentHistory,
            signal,
          },
          onStream,
        );
      } else {
        const [ragResult, authorizedApiContext] = await Promise.all([
          this.ragRetriever.retrieveGroundedContext(prompt, callerContext),
          this.contextResolver
            ? this.contextResolver.resolveAuthorizedApiContext(prompt, callerContext, credentials)
            : Promise.resolve({ hasData: false, contextText: '', sources: [] }),
        ]);
        ragResultFallback = ragResult;
        apiContextFallback = authorizedApiContext;
        const navigationContext = this.contextResolver
          ? this.contextResolver.getPermittedNavigationGuide(prompt, callerContext)
          : '';
        rawGeneration = await this.llmAdapter.generateResponse({
          prompt,
          ragResult,
          callerContext,
          authorizedApiContext,
          navigationContext,
          conversationHistory: recentHistory,
        });
        onStream?.({ type: 'delta', text: rawGeneration.answerText });
      }
    } catch (err: any) {
      if (err instanceof KelemeRequestAbortedError || signal?.aborted) throw new KelemeRequestAbortedError();
      const providerErr = err instanceof KelemeProviderUnavailableException ? err : null;
      // Visible in the server log as well as the interaction log; the message never contains the API key.
      this.logger.warn(
        `Keleme provider error ${providerErr?.kelemeErrorCode || 'KELEME_PROVIDER_ERROR'} (${providerErr?.provider ?? '?'}/${providerErr?.model ?? '?'}): ${String(err?.message || err).slice(0, 300)}`,
      );
      await this.logInteraction({
        callerUserId: this.safeUuid(callerContext.userId),
        actorCode: String(callerContext.actorCode),
        conversationId: this.safeUuid(dto.conversationId),
        correlationId,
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
      ...(ragResultFallback?.retrievedChunks ?? []).map((c: any) => ({
        documentId: c.documentId,
        documentTitle: c.documentTitle,
        sourceOffice: c.sourceOffice,
        chunkIndex: c.chunkIndex,
        relevanceScore: c.relevanceScore,
        kind: 'knowledge_document' as const,
      })),
      ...(apiContextFallback?.sources ?? []),
    ];

    // Stage 6: Persist sanitized turn for authenticated users according to retention policy
    const persisted = await this.tryAppendTurn(callerContext, dto.conversationId, {
      replaceLastTurn: Boolean(dto.regenerate),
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
      correlationId,
      queryClassification: classification.classification,
      outcome,
      providerName: rawGeneration.providerName,
      modelName: rawGeneration.modelName,
      latencyMs: rawGeneration.latencyMs,
      retrievalLatencyMs: rawGeneration.retrievalLatencyMs,
      toolLatencyMs: rawGeneration.toolLatencyMs,
      citedDocIds: rawGeneration.citedDocumentIds,
      toolsUsed: rawGeneration.toolsUsed,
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
      toolsUsed: rawGeneration.toolsUsed ?? [],
      unresolvedNotices: rawGeneration.unresolvedNotices ?? [],
      confidence: rawGeneration.confidenceScore,
      confidenceScore: rawGeneration.confidenceScore,
      piiRedacted: piiResult.piiDetected,
      piiDetected: piiResult.piiDetected,
      providerMode: rawGeneration.providerMode ?? 'extractive_rag',
      providerName: rawGeneration.providerName ?? null,
      modelName: rawGeneration.modelName ?? null,
      latencyMs: rawGeneration.latencyMs ?? null,
      retrievalLatencyMs: rawGeneration.retrievalLatencyMs ?? null,
      toolLatencyMs: rawGeneration.toolLatencyMs ?? null,
      ragCacheHit: rawGeneration.ragCacheHit ?? false,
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

  @Patch('conversations/:id')
  @UseGuards(SmisAuthzGuard)
  async renameConversation(
    @Param('id') id: string,
    @Body() body: { title?: unknown },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.conversationService) throw new NotFoundException('Conversation not found.');
    return this.conversationService.renameConversationForOwner(id, session.userId, body?.title);
  }

  /** Clear history: permanently deletes all of the caller's own conversations. */
  @Delete('conversations')
  @UseGuards(SmisAuthzGuard)
  async clearConversations(@CurrentSession() session: SmisSession) {
    if (!this.conversationService) return { deleted: 0 };
    const res = await this.conversationService.clearConversationsForOwner(session.userId);
    if (this.audit) {
      await this.audit.log({
        entityType: 'KelemeConversation',
        entityId: session.userId,
        eventCategory: 'AI_PRIVACY',
        action: 'KELEME_HISTORY_CLEARED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: { deleted: res.deleted },
      });
    }
    return res;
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
    const callerRoles = Array.from(
      new Set([String(callerContext.actorCode), ...(callerContext.roles ?? []).map(String)]),
    );
    return this.docService.listApprovedDocuments(callerContext.allowedScopes, callerRoles);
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
          collectionName: created.collectionName,
          approvalStatus: created.approvalStatus,
        },
      });
    }

    return created;
  }

  /**
   * Extract text from an uploaded PDF (base64 encoded), partition into section-aware knowledge docs,
   * and optionally auto-approve + generate vector embeddings & FTS indexes.
   */
  @Post('documents/upload-pdf')
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async uploadPdfDocument(
    @Body()
    body: {
      fileBase64?: string;
      fileName?: string;
      title?: string;
      sourceOffice?: 'Registrar' | 'Finance' | 'Academics' | 'Director';
      audienceScope?: 'Public' | 'Student' | 'Parent' | 'Staff' | 'All';
      collectionName?: any;
      module?: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      autoApprove?: boolean;
      partitionBySection?: boolean;
    },
    @CurrentSession() session: SmisSession,
  ) {
    const rawB64 = String(body?.fileBase64 || '').replace(/^data:application\/pdf;base64,/i, '').trim();
    if (!rawB64) {
      throw new BadRequestException('fileBase64 PDF payload is required.');
    }
    const buffer = Buffer.from(rawB64, 'base64');
    const result = await this.docService.ingestPdfBuffer(buffer, {
      title: body.title || body.fileName?.replace(/\.pdf$/i, '') || 'Uploaded Policy PDF',
      sourceOffice: body.sourceOffice || 'Director',
      audienceScope: body.audienceScope,
      collectionName: body.collectionName,
      module: body.module,
      sourceUri: body.fileName ? `upload:${body.fileName}` : 'upload:pdf',
      effectiveFrom: body.effectiveFrom,
      effectiveTo: body.effectiveTo,
      autoApprove: Boolean(body.autoApprove),
      partitionBySection: body.partitionBySection !== false,
      actorUserId: session.userId,
    });

    if (this.audit) {
      await this.audit.log({
        entityType: 'AiKnowledgeDocument',
        entityId: result.documents[0]?.id || result.sourceHash,
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_PDF_INGESTED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: {
          pageCount: result.pageCount,
          sourceHash: result.sourceHash,
          documentCount: result.documents.length,
          totalChunksIndexed: result.totalChunksIndexed,
        },
      });
    }

    return result;
  }

  /**
   * Sync canonical MAFED Academy Knowledge Base (from supplied PDF path when present on host, or built-in v1.0 baseline pack).
   */
  @Post('documents/ingest-baseline-kb')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SmisAuthzGuard)
  @RequireActor(ActorCode.ACT_01, ActorCode.ACT_03)
  async ingestBaselineKnowledgeBase(@CurrentSession() session: SmisSession) {
    const candidatePaths = [
      path.resolve(process.cwd(), 'docs/Mafed_Academy_Keleme_AI_RAG_Knowledge_Base.pdf'),
      path.resolve(process.cwd(), 'Mafed_Academy_Keleme_AI_RAG_Knowledge_Base.pdf'),
    ];
    const existingPdf = candidatePaths.find((p) => fs.existsSync(p));
    const res = await this.docService.ingestBaselineKnowledgePack(session.userId, existingPdf);
    if (this.audit) {
      await this.audit.log({
        entityType: 'AiKnowledgeDocument',
        entityId: 'mafed-kb-v1',
        eventCategory: 'AI_GOVERNANCE',
        action: 'KELEME_BASELINE_KB_SYNCED',
        actorUserId: session.userId,
        actorCode: session.actorCode,
        afterState: res,
      });
    }
    return res;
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
      await this.chunker.chunkDocument(updated.id, updated.rawContent, updated.audienceScope, 780, 90, {
        module: updated.module,
        collectionName: updated.collectionName,
        roleVisibility: updated.roleVisibility,
      });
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
    @Body() body: { approvedByUserId?: string; supersedesDocumentId?: string; supersedeSameTitle?: boolean },
    @CurrentSession() session?: SmisSession,
  ) {
    const approverId = session?.userId ?? body?.approvedByUserId ?? 'system';
    const doc = await this.docService.approveDocument(id, approverId, {
      supersedesDocumentId: body?.supersedesDocumentId,
      supersedeSameTitle: body?.supersedeSameTitle,
    });
    if (doc.rawContent) {
      await this.chunker.chunkDocument(doc.id, doc.rawContent, doc.audienceScope, 780, 90, {
        module: doc.module,
        collectionName: doc.collectionName,
        roleVisibility: doc.roleVisibility,
      });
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
    const chunks = await this.chunker.chunkDocument(doc.id, doc.rawContent, doc.audienceScope, 780, 90, {
      module: doc.module,
      collectionName: doc.collectionName,
      roleVisibility: doc.roleVisibility,
    });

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
    const health = await this.llmAdapter.probeProviderHealth(2000, config);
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

    const systemConfig = this.systemConfig;
    const beforeConfig = await this.llmAdapter.getEffectiveConfig();
    // Every value is validated first, then the independent settings are saved together.
    const changes: Array<() => Promise<void>> = [];
    const save = (key: string, value: unknown, note: string) => {
      changes.push(() => systemConfig.set(key, value, session.personId, note));
    };

    if (dto.provider !== undefined) {
      const allowed = ['local_ollama', 'google_gemini', 'openai_compatible'];
      if (!allowed.includes(dto.provider)) {
        throw new BadRequestException(`Invalid AI provider '${dto.provider}'. Permitted: ${allowed.join(', ')}`);
      }
      save('keleme.provider', dto.provider, 'Keleme AI provider updated');
    }

    if (dto.enabled !== undefined) {
      save('keleme.enabled', Boolean(dto.enabled), 'Keleme AI enabled state updated');
    }

    if (dto.model !== undefined) {
      const cleanModel = dto.model.trim();
      if (!cleanModel) throw new BadRequestException('Model name cannot be empty.');
      save('keleme.model', cleanModel, 'Keleme AI model updated');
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
      save('keleme.local_endpoint', cleanEndpoint, 'Keleme Ollama endpoint updated');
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
      save('keleme.openai_base_url', cleanBase, 'Keleme OpenAI-compatible base URL updated');
    }

    if (dto.retentionDays !== undefined) {
      const days = Math.floor(Number(dto.retentionDays));
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        throw new BadRequestException('retentionDays must be between 1 and 3650.');
      }
      save('keleme.retention_days', days, 'Keleme conversation retention policy updated');
    }
    await Promise.all(changes.map((change) => change()));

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

    const health = await this.llmAdapter.probeProviderHealth(2500, updatedConfig);
    return { config: updatedConfig, health };
  }

  private safeUuid(val?: string | null): string | undefined {
    return val && UUID_REGEX.test(val) ? val : undefined;
  }

  private async tryAppendTurn(
    callerContext: KelemeCallerContext,
    conversationId: string | undefined,
    params: {
      replaceLastTurn?: boolean;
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
        replaceLastTurn: params.replaceLastTurn,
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
    if (this.rateLimits.size > 2000) {
      for (const [key, e] of this.rateLimits) {
        if (now - e.windowStart > this.WINDOW_DURATION_MS) this.rateLimits.delete(key);
      }
    }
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
    correlationId?: string;
    queryClassification: string;
    outcome: string;
    providerName?: string;
    modelName?: string;
    latencyMs?: number;
    retrievalLatencyMs?: number;
    toolLatencyMs?: number;
    errorCode?: string;
    errorDetail?: string;
    citedDocIds: string[];
    toolsUsed?: unknown[];
    redactedSummary: string;
  }): Promise<void> {
    try {
      await this.prisma.aiInteractionLog.create({
        data: {
          callerUserId: data.callerUserId,
          actorCode: data.actorCode,
          conversationId: data.conversationId,
          correlationId: data.correlationId,
          queryClassification: data.queryClassification,
          outcome: data.outcome,
          providerName: data.providerName,
          modelName: data.modelName,
          latencyMs: data.latencyMs,
          retrievalLatencyMs: data.retrievalLatencyMs,
          toolLatencyMs: data.toolLatencyMs,
          errorCode: data.errorCode,
          errorDetail: data.errorDetail,
          citedDocIdsJson: data.citedDocIds as any,
          toolsUsedJson: data.toolsUsed as any,
          redactedSummary: data.redactedSummary,
        },
      });
    } catch {
      // Fallback for legacy/minimal mock Prisma objects that omit new columns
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
}
