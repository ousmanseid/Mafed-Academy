import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { OutboxService } from '../events/outbox.service.js';
import { Errors, OutboxEventType } from '@mafed/shared';
import { Prisma } from '@prisma/client';
import { assertAudienceNamed, nameAudience, readableBySql } from './announcement-audience.js';

export type AudienceScope = 'Public' | 'AllAuthenticated' | 'Role' | 'Grade' | 'Section';

export interface CreateAnnouncementDto {
  title: string;
  body: string;
  audienceScope: AudienceScope;
  audienceFilterJson?: Record<string, unknown>;
}

/** An SMS to the guardians of the audience. Emergency: also to guardians who did not choose SMS. */
export interface AnnouncementSms {
  mode: 'Chosen' | 'Emergency';
  text: string;
}

/** The signed-in reader. Managers see every published notice. */
export interface AnnouncementReader {
  personId: string;
  roleCodes: string[];
  seesAll?: boolean;
}

/** What the public website may see of an announcement. */
export interface PublicNewsItem {
  id: string;
  title: string;
  category: string;
  publishedAt: string;
  body: string;
  applyPath: string | null;
  deadlineDate: string | null;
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
    sms?: AnnouncementSms,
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
    // Only the Director's own route may ask for an SMS, never the content of a draft.
    const { sms: _ignored, ...given } = dto.audienceFilterJson ?? {};
    const named = await nameAudience(this.prisma, dto.audienceScope, given);
    const audienceFilter = sms ? { ...named, sms: { mode: sms.mode, text: sms.text } } : named;

    return await this.prisma.$transaction(async (tx) => {
      const announcement = await tx.announcement.create({
        data: {
          title: dto.title.trim(),
          bodySanitized: sanitizedBody,
          audienceScope: dto.audienceScope,
          audienceFilterJson: Object.keys(audienceFilter).length > 0 ? (audienceFilter as Prisma.InputJsonValue) : undefined,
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
            ...(sms ? { sms: sms.mode } : {}),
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
    assertAudienceNamed(existing.audienceScope, existing.audienceFilterJson);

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
  async getAnnouncementsForFeed(options?: { isPublicOnly?: boolean; reader?: AnnouncementReader }) {
    const reader = options?.isPublicOnly ? undefined : options?.reader;
    let where: Prisma.AnnouncementWhereInput = { audienceScope: 'Public' };
    if (reader?.seesAll) where = {};
    else if (reader) {
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT a.id::text AS id FROM announcement a
         WHERE a.status = 'Published' AND ${readableBySql(reader.personId, reader.roleCodes)}
         ORDER BY a.published_at DESC LIMIT 50`;
      where = { id: { in: rows.map((r) => r.id) } };
    }

    const announcements = await this.prisma.announcement.findMany({
      where: { status: 'Published', ...where },
      orderBy: { publishedAt: 'desc' },
      take: 50,
    });
    const visible = options?.isPublicOnly
      ? announcements.filter((item) => this.isOpenToPublic(item))
      : announcements;

    return visible.map((item) => {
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

  private filterOf(item: { audienceFilterJson: unknown }): Record<string, unknown> {
    const json = item.audienceFilterJson;
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  }

  /** Published by now and, for a vacancy, still open: the last day to apply (Addis Ababa) counts as open. */
  private isOpenToPublic(item: { publishedAt: Date | null; audienceFilterJson: unknown }): boolean {
    if (!item.publishedAt || item.publishedAt.getTime() > Date.now()) return false;
    const { deadlineDate } = this.filterOf(item);
    if (typeof deadlineDate !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(deadlineDate)) return true;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(new Date());
    return deadlineDate.slice(0, 10) >= today;
  }

  private categoryOf(item: { audienceFilterJson: unknown }): string {
    const { category } = this.filterOf(item);
    return typeof category === 'string' && category.trim() ? category.trim() : 'General';
  }

  /** Everything the website may show, newest first, without the bodies. */
  private async publicNewsIndex() {
    const rows = await this.prisma.announcement.findMany({
      where: { status: 'Published', audienceScope: 'Public', publishedAt: { not: null, lte: new Date() } },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, publishedAt: true, audienceFilterJson: true },
      take: 1000,
    });
    return rows.filter((row) => this.isOpenToPublic(row));
  }

  private toPublicNews(row: {
    id: string;
    title: string;
    bodySanitized: string;
    publishedAt: Date | null;
    audienceFilterJson: unknown;
  }): PublicNewsItem {
    const filter = this.filterOf(row);
    // Only our own vacancy pages: never a link to another site or an arbitrary address.
    const applyPath =
      typeof filter.applyPath === 'string' && /^\/vacancies\/[A-Za-z0-9-]+$/.test(filter.applyPath)
        ? filter.applyPath
        : null;
    return {
      id: row.id,
      title: row.title,
      category: this.categoryOf(row),
      publishedAt: row.publishedAt!.toISOString(),
      body: row.bodySanitized,
      applyPath,
      deadlineDate: typeof filter.deadlineDate === 'string' ? filter.deadlineDate.slice(0, 10) : null,
    };
  }

  /** News for the public website. Pinned notices come first; vacancies are always pinned, so they do not count. */
  async listPublicNews(options: { page: number; pageSize: number; category?: string }) {
    const index = await this.publicNewsIndex();
    const categories = [...new Set(index.map((row) => this.categoryOf(row)))].sort();
    const wanted = options.category?.trim().toLowerCase();
    const matching = wanted ? index.filter((row) => this.categoryOf(row).toLowerCase() === wanted) : index;
    const isPinned = (row: (typeof index)[number]) =>
      Boolean(this.filterOf(row).pinned) && this.categoryOf(row) !== 'Vacancy';
    const ordered = [...matching.filter(isPinned), ...matching.filter((row) => !isPinned(row))];

    const pageSize = Math.min(Math.max(Math.trunc(options.pageSize) || 9, 1), 30);
    const totalPages = Math.max(1, Math.ceil(ordered.length / pageSize));
    const page = Math.min(Math.max(Math.trunc(options.page) || 1, 1), totalPages);
    const ids = ordered.slice((page - 1) * pageSize, page * pageSize).map((row) => row.id);
    const rows = ids.length
      ? await this.prisma.announcement.findMany({
          where: { id: { in: ids }, status: 'Published', audienceScope: 'Public' },
          take: ids.length,
        })
      : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    const items = ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [this.toPublicNews(row)] : [];
    });
    return { items, page, pageSize, total: ordered.length, totalPages, categories };
  }

  /** One public article with links to its neighbours. Anything not public answers "not found". */
  async getPublicNewsItem(id: string) {
    const index = await this.publicNewsIndex();
    const position = index.findIndex((row) => row.id === id);
    const row = position < 0 ? null : await this.prisma.announcement.findUnique({ where: { id } });
    if (!row || row.status !== 'Published' || row.audienceScope !== 'Public') {
      throw Errors.notFound('This announcement was not found.');
    }
    const link = (neighbour?: (typeof index)[number]) =>
      neighbour ? { id: neighbour.id, title: neighbour.title } : null;
    return {
      item: this.toPublicNews(row),
      newer: link(index[position - 1]),
      older: link(index[position + 1]),
    };
  }

  /** Is this published notice for the reader? */
  async isReadableBy(announcementId: string, reader: AnnouncementReader): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<unknown[]>`
      SELECT 1 FROM announcement a
       WHERE a.id = ${announcementId}::uuid AND a.status = 'Published' AND ${readableBySql(reader.personId, reader.roleCodes)}`;
    return rows.length > 0;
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
