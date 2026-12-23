import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { PiiOutputGuardService } from './pii-output-guard.service.js';
import { SystemConfigService } from '../config/system-config.service.js';
import type { AuthorizedApiSource } from './llm-adapter.service.js';

export interface ConversationSummaryDto {
  id: string;
  title: string;
  actorCode: string;
  retentionDays: number;
  expiresAt: Date;
  lastMessageAt: Date;
  createdAt: Date;
  messageCount?: number;
}

export interface PersistedMessageDto {
  id: string;
  conversationId: string;
  sender: 'user' | 'keleme';
  content: string;
  citedSources: AuthorizedApiSource[];
  isEscalated: boolean;
  escalationOffice?: string | null;
  providerMode?: string | null;
  confidenceScore?: number | null;
  classification?: string | null;
  piiRedacted: boolean;
  feedbackRating?: 'helpful' | 'not_helpful' | null;
  feedbackComment?: string | null;
  feedbackSubmittedAt?: Date | null;
  createdAt: Date;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class KelemeConversationService {
  private readonly logger = new Logger(KelemeConversationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly piiGuard: PiiOutputGuardService,
    @Optional() private readonly systemConfig?: SystemConfigService,
  ) {}

  private hasDbModels(): boolean {
    return Boolean((this.prisma as any)?.kelemeConversation?.create && (this.prisma as any)?.kelemeMessage?.create);
  }

  async getRetentionDays(): Promise<number> {
    if (!this.systemConfig) return 90;
    const raw = await this.systemConfig.getNumber('keleme.retention_days', 90);
    return Number.isFinite(raw) && raw >= 1 && raw <= 3650 ? Math.floor(raw) : 90;
  }

  private lastPurgeAt = 0;

  /** Retention cleanup, run at most every 10 minutes instead of on every request. */
  private async purgeExpiredIfDue(): Promise<void> {
    const now = Date.now();
    if (now - this.lastPurgeAt < 10 * 60 * 1000) return;
    this.lastPurgeAt = now;
    await this.purgeExpiredConversations();
  }

  async purgeExpiredConversations(): Promise<number> {
    if (!this.hasDbModels()) return 0;
    try {
      const res = await this.prisma.kelemeConversation.deleteMany({
        where: {
          OR: [{ expiresAt: { lt: new Date() } }, { status: 'Deleted' }],
        },
      });
      return res.count;
    } catch (err) {
      this.logger.warn(`Retention cleanup failed: ${err}`);
      return 0;
    }
  }

  async createConversation(
    ownerUserId: string,
    actorCode: string,
    titleInput?: string,
  ): Promise<ConversationSummaryDto> {
    if (!UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) {
      throw new NotFoundException('Authenticated conversation storage is unavailable for this account.');
    }

    await this.purgeExpiredIfDue();
    const retentionDays = await this.getRetentionDays();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000);

    const safeTitle = this.piiGuard.sanitizeForStorage(titleInput || 'New Keleme Session').sanitizedText.slice(0, 140) || 'New Keleme Session';

    const created = await this.prisma.kelemeConversation.create({
      data: {
        ownerUserId,
        actorCode: String(actorCode).slice(0, 30),
        title: safeTitle,
        status: 'Active',
        retentionDays,
        expiresAt,
        lastMessageAt: now,
      },
      include: { _count: { select: { messages: true } } },
    });

    return {
      id: created.id,
      title: created.title,
      actorCode: created.actorCode,
      retentionDays: created.retentionDays,
      expiresAt: created.expiresAt,
      lastMessageAt: created.lastMessageAt,
      createdAt: created.createdAt,
      messageCount: created._count?.messages ?? 0,
    };
  }

  async listConversationsForOwner(ownerUserId: string): Promise<ConversationSummaryDto[]> {
    if (!UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) {
      return [];
    }

    await this.purgeExpiredIfDue();
    const rows = await this.prisma.kelemeConversation.findMany({
      where: {
        ownerUserId,
        status: 'Active',
        expiresAt: { gt: new Date() },
      },
      include: { _count: { select: { messages: true } } },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      actorCode: r.actorCode,
      retentionDays: r.retentionDays,
      expiresAt: r.expiresAt,
      lastMessageAt: r.lastMessageAt,
      createdAt: r.createdAt,
      messageCount: r._count?.messages ?? 0,
    }));
  }

  async getConversationForOwner(
    conversationId: string,
    ownerUserId: string,
  ): Promise<{ conversation: ConversationSummaryDto; messages: PersistedMessageDto[] }> {
    if (!UUID_REGEX.test(conversationId) || !UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) {
      throw new NotFoundException('Conversation not found.');
    }

    const found = await this.prisma.kelemeConversation.findFirst({
      where: {
        id: conversationId,
        ownerUserId,
        status: 'Active',
        expiresAt: { gt: new Date() },
      },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!found) {
      // Uniform 404: never disclose whether another user's conversation ID exists
      throw new NotFoundException('Conversation not found.');
    }

    return {
      conversation: {
        id: found.id,
        title: found.title,
        actorCode: found.actorCode,
        retentionDays: found.retentionDays,
        expiresAt: found.expiresAt,
        lastMessageAt: found.lastMessageAt,
        createdAt: found.createdAt,
        messageCount: found.messages.length,
      },
      messages: found.messages.map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        sender: m.sender === 'user' ? 'user' : 'keleme',
        content: m.contentSanitized,
        citedSources: Array.isArray(m.citedSourcesJson) ? (m.citedSourcesJson as unknown as AuthorizedApiSource[]) : [],
        isEscalated: m.isEscalated,
        escalationOffice: m.escalationOffice,
        providerMode: m.providerMode,
        confidenceScore: m.confidenceScore !== null && m.confidenceScore !== undefined ? Number(m.confidenceScore) : null,
        classification: m.classification,
        piiRedacted: m.piiRedacted,
        feedbackRating: (m.feedbackRating as 'helpful' | 'not_helpful' | null) ?? null,
        feedbackComment: m.feedbackCommentSanitized,
        feedbackSubmittedAt: m.feedbackSubmittedAt,
        createdAt: m.createdAt,
      })),
    };
  }

  async deleteConversationForOwner(conversationId: string, ownerUserId: string): Promise<{ deleted: true; id: string }> {
    if (!UUID_REGEX.test(conversationId) || !UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) {
      throw new NotFoundException('Conversation not found.');
    }

    const existing = await this.prisma.kelemeConversation.findFirst({
      where: { id: conversationId, ownerUserId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Conversation not found.');
    }

    await this.prisma.kelemeConversation.delete({ where: { id: conversationId } });
    return { deleted: true, id: conversationId };
  }

  /** Renames one of the caller's own conversations (uniform 404 for anyone else's). */
  async renameConversationForOwner(
    conversationId: string,
    ownerUserId: string,
    titleInput: unknown,
  ): Promise<ConversationSummaryDto> {
    if (!UUID_REGEX.test(conversationId) || !UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) {
      throw new NotFoundException('Conversation not found.');
    }
    const raw = typeof titleInput === 'string' ? titleInput.replace(/\s+/g, ' ').trim() : '';
    if (!raw) throw new BadRequestException('Give the conversation a name.');
    if (raw.length > 140) throw new BadRequestException('Keep the name under 140 characters.');
    const title = this.piiGuard.sanitizeForStorage(raw).sanitizedText.slice(0, 140);

    const res = await this.prisma.kelemeConversation.updateMany({
      where: { id: conversationId, ownerUserId, status: 'Active', expiresAt: { gt: new Date() } },
      data: { title },
    });
    if (res.count === 0) throw new NotFoundException('Conversation not found.');
    const updated = await this.prisma.kelemeConversation.findUniqueOrThrow({
      where: { id: conversationId },
      include: { _count: { select: { messages: true } } },
    });
    return {
      id: updated.id,
      title: updated.title,
      actorCode: updated.actorCode,
      retentionDays: updated.retentionDays,
      expiresAt: updated.expiresAt,
      lastMessageAt: updated.lastMessageAt,
      createdAt: updated.createdAt,
      messageCount: updated._count?.messages ?? 0,
    };
  }

  /** Permanently deletes every conversation (and its messages) owned by the caller. */
  async clearConversationsForOwner(ownerUserId: string): Promise<{ deleted: number }> {
    if (!UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) return { deleted: 0 };
    const res = await this.prisma.kelemeConversation.deleteMany({ where: { ownerUserId } });
    return { deleted: res.count };
  }

  async getRecentTurnsForOwner(
    conversationId: string,
    ownerUserId: string,
    limit = 16,
  ): Promise<Array<{ sender: 'user' | 'keleme'; content: string }>> {
    if (!UUID_REGEX.test(conversationId) || !UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) {
      return [];
    }

    const conv = await this.prisma.kelemeConversation.findFirst({
      where: {
        id: conversationId,
        ownerUserId,
        status: 'Active',
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!conv) return [];

    const recent = await this.prisma.kelemeMessage.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { sender: true, contentSanitized: true },
    });

    return this.compactHistoryWindow(
      recent.reverse().map((m) => ({
        sender: m.sender === 'user' ? 'user' : 'keleme',
        content: m.contentSanitized,
      })),
    );
  }

  /**
   * Preserves the most recent 10 turns verbatim and condenses earlier turns cleanly if total context exceeds 20,000 chars.
   */
  compactHistoryWindow(
    turns: Array<{ sender: 'user' | 'keleme'; content: string }>,
    maxTotalChars = 20_000,
  ): Array<{ sender: 'user' | 'keleme'; content: string }> {
    const clean = turns
      .filter((t) => t && typeof t.content === 'string' && t.content.trim().length > 0)
      .slice(-20);
    const totalChars = clean.reduce((s, t) => s + t.content.length, 0);
    if (totalChars <= maxTotalChars || clean.length <= 8) {
      return clean;
    }

    const splitIdx = Math.max(0, clean.length - 8);
    const older = clean.slice(0, splitIdx);
    const recent = clean.slice(splitIdx);
    const condensedLines = older
      .map((t) => `${t.sender === 'user' ? 'User' : 'Keleme'}: ${t.content.replace(/\s+/g, ' ').slice(0, 260)}`)
      .join(' | ');

    return [
      {
        sender: 'keleme',
        content: `[Earlier conversation summary]: ${condensedLines.slice(0, 2500)}`,
      },
      ...recent,
    ];
  }

  async appendTurn(params: {
    ownerUserId: string;
    actorCode: string;
    conversationId?: string;
    /** Regenerate: the conversation's last question/answer pair is replaced, not duplicated. */
    replaceLastTurn?: boolean;
    userPrompt: string;
    assistantText: string;
    citedSources: AuthorizedApiSource[];
    isEscalated: boolean;
    escalationOffice?: string | null;
    providerMode?: string | null;
    confidenceScore?: number | null;
    classification?: string | null;
    piiRedacted: boolean;
  }): Promise<{ conversationId: string; userMessageId: string; assistantMessageId: string } | null> {
    if (!UUID_REGEX.test(params.ownerUserId) || !this.hasDbModels()) {
      return null;
    }

    let conversationId = params.conversationId;
    if (conversationId && !UUID_REGEX.test(conversationId)) {
      throw new NotFoundException('Conversation not found.');
    }
    const retention = this.getRetentionDays();
    retention.catch(() => undefined); // awaited below
    if (conversationId) {
      const owned = await this.prisma.kelemeConversation.findFirst({
        where: {
          id: conversationId,
          ownerUserId: params.ownerUserId,
          status: 'Active',
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      });
      if (!owned) {
        throw new NotFoundException('Conversation not found.');
      }
    } else {
      const sanitizedTitle = this.piiGuard
        .sanitizeForStorage(params.userPrompt)
        .sanitizedText.replace(/\s+/g, ' ')
        .trim()
        .slice(0, 90);
      const created = await this.createConversation(
        params.ownerUserId,
        params.actorCode,
        sanitizedTitle || 'Keleme Inquiry',
      );
      conversationId = created.id;
    }

    const userSanitized = this.piiGuard.sanitizeForStorage(params.userPrompt);
    const assistantSanitized = this.piiGuard.sanitizeForStorage(params.assistantText);
    const now = new Date();
    const retentionDays = await retention;
    const newExpiresAt = new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000);

    if (params.replaceLastTurn && params.conversationId) {
      const lastTwo = await this.prisma.kelemeMessage.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        take: 2,
        select: { id: true, sender: true },
      });
      if (lastTwo.length === 2 && lastTwo[0]!.sender !== 'user' && lastTwo[1]!.sender === 'user') {
        await this.prisma.kelemeMessage.deleteMany({ where: { id: { in: lastTwo.map((m) => m.id) }, conversationId } });
      }
    }

    const userMsg = await this.prisma.kelemeMessage.create({
      data: {
        conversationId,
        sender: 'user',
        contentSanitized: userSanitized.sanitizedText,
        classification: params.classification ?? null,
        piiRedacted: userSanitized.piiDetected,
      },
    });

    // The answer is saved after the question so the two keep their order in the conversation.
    const [assistantMsg] = await Promise.all([
      this.prisma.kelemeMessage.create({
        data: {
          conversationId,
          sender: 'keleme',
          contentSanitized: assistantSanitized.sanitizedText,
          citedSourcesJson: params.citedSources as any,
          isEscalated: params.isEscalated,
          escalationOffice: params.escalationOffice ?? null,
          providerMode: params.providerMode ?? null,
          confidenceScore: params.confidenceScore ?? null,
          classification: params.classification ?? null,
          piiRedacted: params.piiRedacted || assistantSanitized.piiDetected,
        },
      }),
      this.prisma.kelemeConversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: now,
          expiresAt: newExpiresAt,
        },
      }),
    ]);

    return {
      conversationId,
      userMessageId: userMsg.id,
      assistantMessageId: assistantMsg.id,
    };
  }

  async submitMessageFeedback(
    messageId: string,
    ownerUserId: string,
    rating: 'helpful' | 'not_helpful',
    comment?: string,
  ): Promise<{ id: string; feedbackRating: string; feedbackComment: string | null; feedbackSubmittedAt: Date }> {
    if (!UUID_REGEX.test(messageId) || !UUID_REGEX.test(ownerUserId) || !this.hasDbModels()) {
      throw new NotFoundException('Message not found.');
    }

    const msg = await this.prisma.kelemeMessage.findFirst({
      where: {
        id: messageId,
        sender: 'keleme',
        conversation: {
          ownerUserId,
          status: 'Active',
        },
      },
      select: { id: true },
    });
    if (!msg) {
      throw new NotFoundException('Message not found.');
    }

    const cleanComment = comment?.trim()
      ? this.piiGuard.sanitizeForStorage(comment.trim()).sanitizedText.slice(0, 500)
      : null;
    const now = new Date();

    const updated = await this.prisma.kelemeMessage.update({
      where: { id: messageId },
      data: {
        feedbackRating: rating,
        feedbackCommentSanitized: cleanComment,
        feedbackSubmittedAt: now,
      },
    });

    return {
      id: updated.id,
      feedbackRating: updated.feedbackRating!,
      feedbackComment: updated.feedbackCommentSanitized,
      feedbackSubmittedAt: updated.feedbackSubmittedAt!,
    };
  }

  /**
   * Aggregated & PII-minimized monitoring feed for Director / SuperAdmin ONLY.
   * Never exposes private user conversation bodies.
   */
  async getMonitoringOverview(limit = 50) {
    if (!(this.prisma as any)?.aiInteractionLog?.findMany) {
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

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const logs = await this.prisma.aiInteractionLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        actorCode: true,
        queryClassification: true,
        outcome: true,
        providerName: true,
        modelName: true,
        latencyMs: true,
        errorCode: true,
        errorDetail: true,
        citedDocIdsJson: true,
        redactedSummary: true,
        createdAt: true,
      },
    });

    const latencies = logs.map((l) => l.latencyMs).filter((v): v is number => typeof v === 'number');
    const avgLatencyMs =
      latencies.length > 0 ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length) : 0;

    return {
      summary: {
        totalQueries: logs.length,
        answered: logs.filter((l) => l.outcome === 'Answered').length,
        escalated: logs.filter((l) => l.outcome === 'EscalatedUnconfirmed').length,
        refused: logs.filter((l) => l.outcome === 'RefusedUnauthorised' || l.outcome === 'RefusedMutation').length,
        blockedPii: logs.filter((l) => l.outcome === 'OutputBlocked').length,
        providerErrors: logs.filter((l) => l.outcome === 'ProviderUnavailable' || Boolean(l.errorCode)).length,
        avgLatencyMs,
      },
      logs: logs.map((l) => ({
        id: l.id,
        actorCode: l.actorCode || 'UNKNOWN',
        queryClassification: l.queryClassification,
        outcome: l.outcome,
        providerName: l.providerName,
        modelName: l.modelName,
        latencyMs: l.latencyMs,
        errorCode: l.errorCode,
        errorDetail: l.errorDetail,
        citedDocCount: Array.isArray(l.citedDocIdsJson) ? l.citedDocIdsJson.length : 0,
        redactedSummary: l.redactedSummary,
        createdAt: l.createdAt,
      })),
    };
  }

  /**
   * Aggregated response feedback review for Director / SuperAdmin ONLY.
   * Excludes ownerUserId and private user prompts to preserve conversation privacy.
   */
  async getFeedbackReview(limit = 50) {
    if (!(this.prisma as any)?.kelemeMessage?.findMany) {
      return { summary: { total: 0, helpful: 0, notHelpful: 0 }, items: [] };
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const items = await this.prisma.kelemeMessage.findMany({
      where: {
        sender: 'keleme',
        feedbackRating: { not: null },
      },
      orderBy: { feedbackSubmittedAt: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        feedbackRating: true,
        feedbackCommentSanitized: true,
        feedbackSubmittedAt: true,
        providerMode: true,
        classification: true,
        isEscalated: true,
        escalationOffice: true,
        confidenceScore: true,
        citedSourcesJson: true,
        conversation: {
          select: { actorCode: true },
        },
      },
    });

    return {
      summary: {
        total: items.length,
        helpful: items.filter((i) => i.feedbackRating === 'helpful').length,
        notHelpful: items.filter((i) => i.feedbackRating === 'not_helpful').length,
      },
      items: items.map((i) => ({
        messageId: i.id,
        actorCode: i.conversation?.actorCode || 'UNKNOWN',
        rating: i.feedbackRating,
        comment: i.feedbackCommentSanitized,
        providerMode: i.providerMode,
        classification: i.classification,
        isEscalated: i.isEscalated,
        escalationOffice: i.escalationOffice,
        confidenceScore: i.confidenceScore !== null && i.confidenceScore !== undefined ? Number(i.confidenceScore) : null,
        citedSourcesCount: Array.isArray(i.citedSourcesJson) ? i.citedSourcesJson.length : 0,
        submittedAt: i.feedbackSubmittedAt,
      })),
    };
  }
}
