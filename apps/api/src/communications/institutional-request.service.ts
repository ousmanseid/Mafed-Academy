import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { Errors } from '@mafed/shared';

export type RequestCategory =
  | 'AcademicInquiry'
  | 'FeeClarification'
  | 'DocumentIssue'
  | 'Complaint';

export type RequestPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type RequestStatus =
  | 'Submitted'
  | 'Assigned'
  | 'InProgress'
  | 'PendingUserResponse'
  | 'Resolved'
  | 'Closed'
  | 'Rejected';

export interface SubmitRequestDto {
  studentId?: string;
  category: RequestCategory;
  priority?: RequestPriority;
  initialMessage: string;
}

export interface AddCommentDto {
  body: string;
  isInternalNote?: boolean;
}

/**
 * Enterprise Institutional Request & Support Ticket Service (MOD-13, WF-17, TC-054, TC-072)
 * Source Authority: ARCHITECTURE.md, WF-17, TC-054, TC-072, SC-19
 *
 * Rules:
 * - Ticket numbers follow sequential REQ-YYYY-NNNNNN format
 * - Automatic SLA due date computation based on priority:
 *   - URGENT: 24 hours
 *   - HIGH: 48 hours
 *   - MEDIUM: 120 hours (5 days)
 *   - LOW: 168 hours (7 days)
 * - SC-19: Comments are sanitized before storage
 * - Internal staff notes are strictly hidden from non-staff users
 */
@Injectable()
export class InstitutionalRequestService {
  private readonly logger = new Logger(InstitutionalRequestService.name);

  public static readonly ALLOWED_CATEGORIES: RequestCategory[] = [
    'AcademicInquiry',
    'FeeClarification',
    'DocumentIssue',
    'Complaint',
  ];

  public static readonly SLA_HOURS: Record<RequestPriority, number> = {
    URGENT: 24,
    HIGH: 48,
    MEDIUM: 120,
    LOW: 168,
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Helper: SC-19 text sanitizer
   */
  private sanitizeText(raw: string): string {
    if (!raw) return '';
    return raw
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<\/?(iframe|object|embed|form|input|button)[^>]*>/gi, '')
      .trim();
  }

  /**
   * Submit an institutional inquiry or ticket (TC-054, TC-072)
   */
  async submitRequest(dto: SubmitRequestDto, submitterUserId: string) {
    if (!InstitutionalRequestService.ALLOWED_CATEGORIES.includes(dto.category)) {
      throw Errors.validation(`Invalid request category '${dto.category}'.`);
    }

    if (!dto.initialMessage || dto.initialMessage.trim().length < 10) {
      throw Errors.validation('Initial message must be at least 10 characters.');
    }

    const priority: RequestPriority = dto.priority || 'MEDIUM';
    const slaHours = InstitutionalRequestService.SLA_HOURS[priority] || 120;
    const dueAt = new Date(Date.now() + slaHours * 3600 * 1000);

    return await this.prisma.$transaction(async (tx) => {
      // 1. Generate sequential ticket number: REQ-YYYY-NNNNNN
      const year = new Date().getFullYear();
      const prefix = `REQ-${year}-`;
      const count = await tx.institutionalRequest.count({
        where: { ticketNumber: { startsWith: prefix } },
      });
      const ticketNumber = `${prefix}${String(count + 1).padStart(6, '0')}`;

      // 2. Create Request record
      const request = await tx.institutionalRequest.create({
        data: {
          ticketNumber,
          submittedByUserId: submitterUserId,
          studentId: dto.studentId || null,
          category: dto.category,
          priority,
          status: 'Submitted',
          dueAt,
        },
      });

      // 3. Create initial comment
      await tx.requestComment.create({
        data: {
          requestId: request.id,
          authorUserId: submitterUserId,
          bodySanitized: this.sanitizeText(dto.initialMessage),
          isInternalNote: false,
        },
      });

      // 4. Audit log
      await this.audit.log(
        {
          actorUserId: submitterUserId,
          action: 'INSTITUTIONAL_REQUEST_SUBMITTED',
          entityType: 'InstitutionalRequest',
          entityId: request.id,
          details: {
            ticketNumber,
            category: dto.category,
            priority,
            dueAt: dueAt.toISOString(),
          },
        },
        tx,
      );

      this.logger.log(`Created institutional request ${ticketNumber} (Category: ${dto.category})`);
      return request;
    });
  }

  /**
   * Assign request to staff officer (WF-17)
   */
  async assignRequest(requestId: string, ownerUserId: string, actorUserId: string) {
    const existing = await this.prisma.institutionalRequest.findUnique({
      where: { id: requestId },
    });

    if (!existing) {
      throw Errors.notFound(`Institutional request ${requestId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.institutionalRequest.update({
        where: { id: requestId },
        data: {
          ownerUserId,
          status: existing.status === 'Submitted' ? 'Assigned' : existing.status,
        },
      });

      await this.audit.log(
        {
          actorUserId,
          action: 'INSTITUTIONAL_REQUEST_ASSIGNED',
          entityType: 'InstitutionalRequest',
          entityId: requestId,
          details: {
            assignedToUserId: ownerUserId,
            status: updated.status,
          },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Add comment to ticket (SC-19 sanitized, supports internal notes)
   */
  async addComment(
    requestId: string,
    dto: AddCommentDto,
    authorUserId: string,
  ) {
    if (!dto.body || dto.body.trim().length === 0) {
      throw Errors.validation('Comment body cannot be empty.');
    }

    const request = await this.prisma.institutionalRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      throw Errors.notFound(`Institutional request ${requestId} not found.`);
    }

    if (request.status === 'Closed') {
      throw Errors.illegalState('Cannot comment on a Closed request.', 'REQUEST_CLOSED');
    }

    return await this.prisma.$transaction(async (tx) => {
      const sanitized = this.sanitizeText(dto.body);

      const comment = await tx.requestComment.create({
        data: {
          requestId,
          authorUserId,
          bodySanitized: sanitized,
          isInternalNote: dto.isInternalNote ?? false,
        },
      });

      // Update status if user responded to pending state
      if (
        request.submittedByUserId === authorUserId &&
        request.status === 'PendingUserResponse'
      ) {
        await tx.institutionalRequest.update({
          where: { id: requestId },
          data: { status: 'InProgress' },
        });
      }

      await this.audit.log(
        {
          actorUserId: authorUserId,
          action: 'REQUEST_COMMENT_ADDED',
          entityType: 'RequestComment',
          entityId: comment.id,
          details: {
            requestId,
            isInternalNote: comment.isInternalNote,
          },
        },
        tx,
      );

      return comment;
    });
  }

  /**
   * Resolve request
   */
  async resolveRequest(requestId: string, resolutionSummary: string, actorUserId: string) {
    const request = await this.prisma.institutionalRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      throw Errors.notFound(`Institutional request ${requestId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.institutionalRequest.update({
        where: { id: requestId },
        data: {
          status: 'Resolved',
        },
      });

      if (resolutionSummary) {
        await tx.requestComment.create({
          data: {
            requestId,
            authorUserId: actorUserId,
            bodySanitized: `[RESOLVED]: ${this.sanitizeText(resolutionSummary)}`,
            isInternalNote: false,
          },
        });
      }

      await this.audit.log(
        {
          actorUserId,
          action: 'INSTITUTIONAL_REQUEST_RESOLVED',
          entityType: 'InstitutionalRequest',
          entityId: requestId,
          details: { resolutionSummary },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Close request with closure reason
   */
  async closeRequest(requestId: string, closureReason: string, actorUserId: string) {
    const request = await this.prisma.institutionalRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      throw Errors.notFound(`Institutional request ${requestId} not found.`);
    }

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.institutionalRequest.update({
        where: { id: requestId },
        data: {
          status: 'Closed',
          closureReason: closureReason || 'Closed by officer',
        },
      });

      await this.audit.log(
        {
          actorUserId,
          action: 'INSTITUTIONAL_REQUEST_CLOSED',
          entityType: 'InstitutionalRequest',
          entityId: requestId,
          details: { closureReason },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Retrieve request by ID (internal notes filtered for non-staff)
   */
  async getRequestById(requestId: string, isStaff = false) {
    const request = await this.prisma.institutionalRequest.findUnique({
      where: { id: requestId },
      include: {
        comments: {
          where: isStaff ? undefined : { isInternalNote: false },
          orderBy: { createdAt: 'asc' },
        },
        attachments: true,
      },
    });

    if (!request) {
      throw Errors.notFound(`Institutional request ${requestId} not found.`);
    }

    return request;
  }

  /**
   * List requests submitted by user
   */
  async listUserRequests(userId: string) {
    return await this.prisma.institutionalRequest.findMany({
      where: { submittedByUserId: userId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { comments: true } },
        // The submitter's own thread: internal staff notes are never included.
        comments: {
          where: { isInternalNote: false },
          orderBy: { createdAt: 'asc' },
          select: { id: true, authorUserId: true, bodySanitized: true, createdAt: true },
        },
      },
    });
  }

  /**
   * Staff queue listing with filters
   */
  async listStaffQueue(filter?: {
    category?: RequestCategory;
    priority?: RequestPriority;
    status?: RequestStatus;
    ownerUserId?: string;
  }) {
    return await this.prisma.institutionalRequest.findMany({
      where: {
        category: filter?.category,
        priority: filter?.priority,
        status: filter?.status,
        ownerUserId: filter?.ownerUserId,
      },
      include: {
        comments: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, authorUserId: true, bodySanitized: true, isInternalNote: true, createdAt: true },
        },
      },
      orderBy: [{ priority: 'desc' }, { dueAt: 'asc' }],
      take: 150,
    });
  }
}
