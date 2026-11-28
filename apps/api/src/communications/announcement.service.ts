import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';

export type AudienceScope = 'Public' | 'AllAuthenticated' | 'Role' | 'Grade' | 'Section';

export interface CreateAnnouncementDto {
  title: string;
  body: string;
  audienceScope: AudienceScope;
  audienceFilterJson?: Record<string, unknown>;
}

export interface AnnouncementResult {
  id: string;
  title: string;
  bodySanitized: string;
  audienceScope: string;
  audienceFilterJson: any;
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
}

/**
 * Enterprise Institutional Announcement Service (MOD-13, WF-15, TC-052)
 * Source Authority: ARCHITECTURE.md, WF-15, TC-052, SC-19, EV-11
 *
 * Rules:
 * - SC-19: All rich text content sanitized to neutralize XSS/script injection before storage
 * - EV-11: Emits EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED transactional outbox event upon publication
 * - Audience scoping: Public, AllAuthenticated, Role, Grade, Section
 * - Lifecycle: Draft -> Published (or Withdrawn/Expired)
 */
@Injectable()
export class AnnouncementService {
  private readonly logger = new Logger(AnnouncementService.name);

  public static readonly ALLOWED_AUDIENCES: AudienceScope[] = [
    'Public',
    'AllAuthenticated',
    'Role',
    'Grade',
    'Section',
  ];

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * Helper: SC-19 HTML & script injection sanitizer
   */
  public sanitizeContent(rawHtml: string): string {
    if (!rawHtml) return '';

    // Strip script tags and content
    let clean = rawHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

    // Strip iframe, object, embed, form, input, button tags
    clean = clean.replace(/<\/?(iframe|object|embed|form|input|button|meta|link)[^>]*>/gi, '');

    // Strip inline event handlers (onclick, onerror, onload, etc.)
    clean = clean.replace(/\s+on\w+="[^"]*"/gi, '');
    clean = clean.replace(/\s+on\w+='[^']*'/gi, '');
    clean = clean.replace(/\s+on\w+=\S+/gi, '');

    // Neutralize javascript: pseudo-protocol in href/src
    clean = clean.replace(/href\s*=\s*(['"]?)\s*javascript:[^'"]*\1/gi, 'href="#"');
    clean = clean.replace(/src\s*=\s*(['"]?)\s*javascript:[^'"]*\1/gi, 'src="#"');

    return clean.trim();
  }

  /**
   * Create a draft institutional announcement (WF-15, SC-19)
   */
  async createDraft(
    dto: CreateAnnouncementDto,
    authorUserId: string,
  ): Promise<AnnouncementResult> {
    if (!dto.title || dto.title.trim().length < 5) {
      throw Errors.validation('Announcement title must be at least 5 characters.');
    }

    if (!dto.body || dto.body.trim().length < 10) {
      throw Errors.validation('Announcement body must be at least 10 characters.');
    }

    if (!AnnouncementService.ALLOWED_AUDIENCES.includes(dto.audienceScope)) {
      throw Errors.validation(`Invalid audience scope '${dto.audienceScope}'.`);
    }

    const sanitizedBody = this.sanitizeContent(dto.body);

    return await this.prisma.$transaction(async (tx) => {
      const announcement = await tx.announcement.create({
        data: {
          title: dto.title.trim(),
          bodySanitized: sanitizedBody,
          audienceScope: dto.audienceScope,
          audienceFilterJson: dto.audienceFilterJson
            ? (dto.audienceFilterJson as Prisma.InputJsonValue)
            : undefined,
          status: 'Draft',
        },
      });

      await this.audit.log(
        {
          actorUserId: authorUserId,
          action: 'ANNOUNCEMENT_DRAFTED',
          entityType: 'Announcement',
          entityId: announcement.id,
          details: {
            title: announcement.title,
            audienceScope: announcement.audienceScope,
          },
        },
        tx,
      );

      this.logger.log(`Created announcement draft ${announcement.id}: "${announcement.title}"`);
      return announcement;
    });
  }

  /**
   * Publish an announcement and emit EV-11 transactional event (WF-15, EV-11, TC-052)
   */
  async publishAnnouncement(
    announcementId: string,
    publisherUserId: string,
  ): Promise<AnnouncementResult> {
    const existing = await this.prisma.announcement.findUnique({
      where: { id: announcementId },
    });

    if (!existing) {
      throw Errors.notFound(`Announcement ${announcementId} not found.`);
    }

    if (existing.status === 'Published') {
      throw Errors.illegalState('Announcement is already published.', 'ALREADY_PUBLISHED');
    }

    if (existing.status === 'Withdrawn') {
      throw Errors.illegalState('Cannot publish a withdrawn announcement.', 'ALREADY_WITHDRAWN');
    }

    return await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const published = await tx.announcement.update({
        where: { id: announcementId },
        data: {
          status: 'Published',
          publishedAt: now,
        },
      });

      // Emit EV-11 outbox event
      await this.outbox.emit(
        {
          eventType: OutboxEventType.EV_11_ANNOUNCEMENT_OR_ALERT_PUBLISHED,
          aggregateType: 'Announcement',
          aggregateId: published.id,
          payload: {
            announcementId: published.id,
            title: published.title,
            audienceScope: published.audienceScope as any,
            audienceFilter: published.audienceFilterJson as any,
            publishedByUserId: publisherUserId,
            publishedAt: now.toISOString(),
          },
        },
        tx,
      );

      // Audit log
      await this.audit.log(
        {
          actorUserId: publisherUserId,
          action: 'ANNOUNCEMENT_PUBLISHED',
          entityType: 'Announcement',
          entityId: published.id,
          details: {
            title: published.title,
            audienceScope: published.audienceScope,
            publishedAt: now.toISOString(),
          },
        },
        tx,
      );

      this.logger.log(`Published announcement ${published.id}: "${published.title}"`);
      return published;
    });
  }

  /**
   * Withdraw an announcement
   */
  async withdrawAnnouncement(
    announcementId: string,
    reason: string,
    actorUserId: string,
  ): Promise<AnnouncementResult> {
    const existing = await this.prisma.announcement.findUnique({
      where: { id: announcementId },
    });

    if (!existing) {
      throw Errors.notFound(`Announcement ${announcementId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.announcement.update({
        where: { id: announcementId },
        data: { status: 'Withdrawn' },
      });

      await this.audit.log(
        {
          actorUserId,
          action: 'ANNOUNCEMENT_WITHDRAWN',
          entityType: 'Announcement',
          entityId: announcementId,
          details: { reason },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Retrieve active announcements for public visitors or authenticated users
   */
  async getAnnouncementsForFeed(options?: {
    isPublicOnly?: boolean;
    roleCodes?: string[];
    gradeId?: string;
  }) {
    const scopes: string[] = ['Public'];

    if (!options?.isPublicOnly) {
      scopes.push('AllAuthenticated');
      if (options?.roleCodes && options.roleCodes.length > 0) {
        scopes.push('Role');
      }
      if (options?.gradeId) {
        scopes.push('Grade');
      }
    }

    const announcements = await this.prisma.announcement.findMany({
      where: {
        status: 'Published',
        audienceScope: { in: scopes },
      },
      orderBy: { publishedAt: 'desc' },
      take: 50,
    });

    return announcements.map((item) => {
      const filter =
        item.audienceFilterJson && typeof item.audienceFilterJson === 'object'
          ? (item.audienceFilterJson as Record<string, any>)
          : {};
      return {
        ...item,
        content: item.bodySanitized,
        category: typeof filter.category === 'string' ? filter.category : 'General',
        targetAudience:
          typeof filter.targetAudience === 'string' ? filter.targetAudience : item.audienceScope,
        vacancyId: typeof filter.vacancyId === 'string' ? filter.vacancyId : null,
        applyPath: typeof filter.applyPath === 'string' ? filter.applyPath : null,
        deadlineDate: typeof filter.deadlineDate === 'string' ? filter.deadlineDate : null,
        pinned: Boolean(filter.pinned),
      };
    });
  }

  /**
   * Retrieve announcement by ID
   */
  async getAnnouncementById(announcementId: string) {
    const announcement = await this.prisma.announcement.findUnique({
      where: { id: announcementId },
    });

    if (!announcement) {
      throw Errors.notFound(`Announcement ${announcementId} not found.`);
    }

    return announcement;
  }
}
