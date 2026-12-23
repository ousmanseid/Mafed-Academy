import {
  Body,
  Controller,
  Get,
  Headers,
  HttpException,
  Optional,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import * as crypto from 'node:crypto';
import type { Request } from 'express';
import {
  ActorCode,
  AdmissionDecisionSchema,
  IssueOfferSchema,
  SubmitAdmissionApplicationSchema,
  VerifyDocumentSchema,
  Errors,
} from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  SkipSessionHydration,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { AdmissionCampaignService } from './admission-campaign.service.js';
import { AdmissionApplicationService } from './admission-application.service.js';
import { DocumentVerificationService } from './document-verification.service.js';
import { AdmissionDecisionService } from './admission-decision.service.js';
import { SeatReservationService } from './seat-reservation.service.js';
import { OfferAcceptanceService } from './offer-acceptance.service.js';
import { TransferVerificationService } from './transfer-verification.service.js';
import { EnrollmentWorkflowService } from '../portals/enrollment-workflow.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { IamMailerService, OFFICIAL_SCHOOL_EMAIL } from '../iam/iam-mailer.service.js';
import { ImapInboxService } from '../iam/imap-inbox.service.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { RealtimeService } from '../events/realtime.service.js';

@Controller('admissions')
@UseGuards(SmisAuthzGuard)
export class AdmissionsController {
  private readonly inboundReplyCache = new Map<string, { value: any; expiresAt: number }>();
  private readonly inboundReplyInFlight = new Map<string, Promise<any>>();

  constructor(
    private readonly campaignService: AdmissionCampaignService,
    private readonly applicationService: AdmissionApplicationService,
    private readonly docVerificationService: DocumentVerificationService,
    private readonly decisionService: AdmissionDecisionService,
    private readonly reservationService: SeatReservationService,
    private readonly offerAcceptanceService: OfferAcceptanceService,
    @Optional() private readonly workflowService?: EnrollmentWorkflowService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly transferVerificationService?: TransferVerificationService,
    @Optional() private readonly mailer?: IamMailerService,
    @Optional() private readonly imapInbox?: ImapInboxService,
    @Optional() private readonly audit?: AuditLogService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /**
   * Inquiries sent through the public website contact form (POST /public/contact), newest first.
   * Returns stored outbound reply history so staff can see whether replies were accepted by SMTP.
   * Search covers reference, name, e-mail and subject.
   */
  @Get('inquiries')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async listContactInquiries(
    @Query('q') q?: string,
    @Query('take') takeRaw?: string,
    @Query('skip') skipRaw?: string,
    /** answered = at least one reply was sent; waiting = none was. */
    @Query('reply') reply?: string,
    @Query('delivery') delivery?: string,
  ) {
    if (!this.prisma) {
      throw Errors.illegalState('Inquiry records are unavailable.', 'INQUIRIES_UNAVAILABLE');
    }
    const pageSize = Math.min(Math.max(Number(takeRaw) || 25, 1), 100);
    const skip = Math.max(Number(skipRaw) || 0, 0);
    const term = typeof q === 'string' ? q.trim().slice(0, 80) : '';
    if (reply && !['answered', 'waiting'].includes(reply)) throw Errors.validation("'reply' must be answered or waiting.");
    if (delivery && !['Delivered', 'PendingEmail', 'EmailDeliveryFailed'].includes(delivery)) {
      throw Errors.validation("'delivery' must be Delivered, PendingEmail or EmailDeliveryFailed.");
    }
    // Inquiries without a sent reply may have no reply list at all, so they are found as "not answered".
    const answered = reply
      ? (
          await this.prisma.systemConfig.findMany({
            where: { category: 'ContactInquiries', valueJson: { path: ['replies'], array_contains: [{ sent: true }] } },
            select: { key: true },
          })
        ).map((r) => r.key)
      : [];
    const where = {
      category: 'ContactInquiries',
      key: {
        startsWith: 'contact.inquiry.',
        ...(reply === 'answered' ? { in: answered } : reply === 'waiting' ? { notIn: answered } : {}),
      },
      ...(delivery ? { valueJson: { path: ['status'], equals: delivery } } : {}),
      ...(term
        ? {
            OR: [
              { key: { contains: term.toUpperCase() } },
              ...(['senderName', 'senderEmail', 'subject'] as const).map((field) => ({
                valueJson: { path: [field], string_contains: term },
              })),
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.systemConfig.count({ where }),
      this.prisma.systemConfig.findMany({
        where,
        select: { key: true, valueJson: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: pageSize,
        skip,
      }),
    ]);
    return {
      total,
      rows: rows.map((r) => {
        const v = (r.valueJson ?? {}) as Record<string, unknown>;
        const str = (x: unknown) => (typeof x === 'string' ? x : '');
        const rawReplies = Array.isArray(v.replies) ? v.replies : [];
        const rawInbound = Array.isArray(v.inboundReplies) ? v.inboundReplies : [];
        return {
          referenceId: str(v.referenceId) || r.key.replace('contact.inquiry.', ''),
          senderName: str(v.senderName),
          senderEmail: str(v.senderEmail),
          subject: str(v.subject),
          message: str(v.message),
          deliveryStatus: str(v.status),
          destinationEmail: str(v.destinationEmail),
          originalMessageId: str(v.messageId) || null,
          submittedAt: str(v.submittedAt) || r.updatedAt.toISOString(),
          replies: rawReplies.map((item) => {
            const rep = (item ?? {}) as Record<string, unknown>;
            return {
              id: str(rep.id),
              subject: str(rep.subject),
              message: str(rep.message),
              sent: Boolean(rep.sent),
              status: str(rep.status),
              messageId: str(rep.messageId) || null,
              error: str(rep.error) || null,
              recipientEmail: str(rep.recipientEmail),
              replyToEmail: str(rep.replyToEmail),
              repliedByName: str(rep.repliedByName) || 'Mafed Academy Staff',
              repliedAt: str(rep.repliedAt),
            };
          }),
          inboundReplies: rawInbound.map((item) => {
            const inb = (item ?? {}) as Record<string, unknown>;
            return {
              inboundKey: str(inb.inboundKey),
              from: str(inb.from),
              fromEmail: str(inb.fromEmail),
              subject: str(inb.subject),
              textBody: str(inb.textBody),
              messageId: str(inb.messageId) || null,
              inReplyTo: str(inb.inReplyTo) || null,
              attachments: Array.isArray(inb.attachments) ? inb.attachments : [],
              receivedAt: str(inb.receivedAt),
              status: str(inb.status) || 'RECEIVED',
            };
          }),
        };
      }),
    };
  }

  /**
   * Read-only IMAP lookup scoped strictly to messages carrying an INQ- reference in Subject,
   * so admissions staff see inbound visitor replies without exposing non-inquiry mail (HR/security).
   */
  @Get('inquiries/inbound-replies')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async listInboundInquiryReplies(
    @Query('limit') limitRaw?: string,
    @Query('fresh') freshRaw?: string,
  ) {
    if (!this.imapInbox) {
      return { ok: false, mailbox: 'INBOX', totalMessages: null, messages: [], error: 'IMAP inbox service unavailable.' };
    }
    const limit = Math.min(Math.max(Number(limitRaw) || 25, 1), 50);
    const cacheKey = String(limit);
    const bypass = freshRaw === 'true' || freshRaw === '1';
    if (!bypass) {
      const hit = this.inboundReplyCache.get(cacheKey);
      if (hit && Date.now() < hit.expiresAt) return hit.value;
      const pending = this.inboundReplyInFlight.get(cacheKey);
      if (pending) return pending;
    }
    const req = this.imapInbox
      .listRecentInboxHeaders({
        limit,
        refPrefix: 'INQ-',
      })
      .then((res) => {
        if (res && typeof res === 'object' && (res as any).ok !== false) {
          this.inboundReplyCache.set(cacheKey, { value: res, expiresAt: Date.now() + 30_000 });
        }
        return res;
      })
      .finally(() => {
        if (this.inboundReplyInFlight.get(cacheKey) === req) {
          this.inboundReplyInFlight.delete(cacheKey);
        }
      });
    this.inboundReplyInFlight.set(cacheKey, req);
    return req;
  }

  /**
   * Sends a real email reply to the original website contact-form sender from
   * Mafed Academy <mafedacademyteam@gmail.com> with Reply-To set to the official school mailbox.
   * Persists the reply attempt and SMTP acceptance status on the inquiry record.
   */
  @Post('inquiries/:referenceId/reply')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async replyToContactInquiry(
    @Param('referenceId') rawRef: string,
    @Body() body: { subject?: string; message?: string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.prisma) {
      throw Errors.illegalState('Inquiry records are unavailable.', 'INQUIRIES_UNAVAILABLE');
    }
    const referenceId = String(rawRef || '').trim().toUpperCase();
    if (!/^INQ-\d{4}-[A-F0-9]{4,10}$/.test(referenceId)) {
      throw Errors.validation('Invalid inquiry reference identifier.');
    }
    const replyMessage = String(body?.message || '').trim();
    if (replyMessage.length < 5) {
      throw Errors.validation('Reply message must be at least 5 characters.');
    }
    if (replyMessage.length > 5000) {
      throw Errors.validation('Reply message cannot exceed 5,000 characters.');
    }
    const replySubject = typeof body?.subject === 'string' ? body.subject.trim().slice(0, 180) : '';

    const inquiryKey = `contact.inquiry.${referenceId}`;
    const existing = await this.prisma.systemConfig.findUnique({ where: { key: inquiryKey } });
    if (!existing) {
      throw Errors.notFound(`Inquiry ${referenceId} not found.`);
    }
    const value = (existing.valueJson ?? {}) as Record<string, unknown>;
    const senderEmail = typeof value.senderEmail === 'string' ? value.senderEmail.trim() : '';
    const senderName = typeof value.senderName === 'string' ? value.senderName.trim() : 'Valued Visitor';
    const originalSubject = typeof value.subject === 'string' ? value.subject.trim() : 'Website Inquiry';
    const originalMessage = typeof value.message === 'string' ? value.message : '';
    const originalSubmittedAt = typeof value.submittedAt === 'string' ? value.submittedAt : existing.updatedAt.toISOString();
    const originalMessageId = typeof value.messageId === 'string' ? value.messageId : null;

    if (!senderEmail || !(this.mailer?.isValidEmail(senderEmail) ?? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail))) {
      throw Errors.validation('This inquiry has no valid external sender email address to reply to.');
    }

    let repliedByName = 'Mafed Academy Admissions Team';
    if (typeof (this.prisma as any).userAccount?.findUnique === 'function') {
      const user = await this.prisma.userAccount
        .findUnique({
          where: { id: session.userId },
          select: { person: { select: { firstName: true, lastName: true } } },
        })
        .catch(() => null);
      const full = `${user?.person?.firstName ?? ''} ${user?.person?.lastName ?? ''}`.trim();
      if (full) repliedByName = full;
    }

    const mailResult = this.mailer
      ? await this.mailer.sendContactInquiryReply({
          toEmail: senderEmail,
          recipientName: senderName,
          referenceId,
          originalSubject,
          originalMessage,
          originalSubmittedAt,
          originalMessageId,
          replySubject: replySubject || undefined,
          replyMessage,
          repliedByName,
          triggeredByUserId: session.userId,
        })
      : {
          sent: false,
          status: 'SMTP_NOT_CONFIGURED' as const,
          error: 'Mailer service unavailable.',
          senderEmail: OFFICIAL_SCHOOL_EMAIL,
          replyToEmail: OFFICIAL_SCHOOL_EMAIL,
        };

    const replyRecord = {
      id: `rep_${crypto.randomBytes(6).toString('hex')}`,
      subject: mailResult.subject || replySubject || `Re: ${originalSubject} [${referenceId}]`,
      message: replyMessage,
      sent: mailResult.sent,
      status: mailResult.status,
      messageId: mailResult.messageId || null,
      error: mailResult.error || null,
      recipientEmail: senderEmail,
      replyToEmail: mailResult.replyToEmail || this.mailer?.getContactReceiverEmail() || OFFICIAL_SCHOOL_EMAIL,
      repliedByUserId: session.userId,
      repliedByName,
      repliedAt: new Date().toISOString(),
    };

    // Row-locked update prevents concurrent staff replies or IMAP sync from overwriting each other.
    if (typeof (this.prisma as any).$transaction === 'function' && typeof (this.prisma as any).$queryRaw === 'function') {
      await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ value_json: any }>>`
          SELECT value_json FROM system_config WHERE key = ${inquiryKey} FOR UPDATE`;
        const latest = ((locked[0]?.value_json ?? value) || {}) as Record<string, unknown>;
        const priorReplies = Array.isArray(latest.replies) ? latest.replies : [];
        const nextReplies = [...priorReplies, replyRecord];
        await tx.systemConfig.update({
          where: { key: inquiryKey },
          data: {
            valueJson: {
              ...latest,
              replies: nextReplies,
              replyCount: nextReplies.length,
              lastRepliedAt: replyRecord.repliedAt,
            } as any,
          },
        });
      });
    } else {
      const priorReplies = Array.isArray(value.replies) ? value.replies : [];
      const nextReplies = [...priorReplies, replyRecord];
      await this.prisma.systemConfig.update({
        where: { key: inquiryKey },
        data: {
          valueJson: {
            ...value,
            replies: nextReplies,
            replyCount: nextReplies.length,
            lastRepliedAt: replyRecord.repliedAt,
          } as any,
        },
      });
    }

    await this.audit?.log({
      entityType: 'ContactInquiry',
      entityId: referenceId,
      eventCategory: 'Communications',
      action: mailResult.sent ? 'CONTACT_INQUIRY_REPLIED' : 'CONTACT_INQUIRY_REPLY_FAILED',
      actorUserId: session.userId,
      reason: mailResult.error || undefined,
      afterState: {
        referenceId,
        replyId: replyRecord.id,
        recipientEmail: senderEmail,
        replyToEmail: replyRecord.replyToEmail,
        deliveryStatus: mailResult.status,
        providerMessageId: mailResult.messageId || null,
      },
    });

    this.realtime?.publish({ domain: 'admissions', action: 'inquiry.replied', broad: true });

    if (!mailResult.sent) {
      throw new HttpException(
        {
          success: false,
          code: 'EMAIL_DELIVERY_FAILED',
          referenceId,
          reply: replyRecord,
          message: `Reply could not be accepted by the mail server for ${senderEmail} (${mailResult.error || mailResult.status}).`,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }

    return {
      success: true,
      referenceId,
      reply: replyRecord,
    };
  }

  /** Retries a previously failed inquiry reply atomically (never duplicates an already sent reply). */
  @Post('inquiries/:referenceId/replies/:replyId/retry')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async retryContactInquiryReply(
    @Param('referenceId') rawRef: string,
    @Param('replyId') replyId: string,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.prisma) {
      throw Errors.illegalState('Inquiry records are unavailable.', 'INQUIRIES_UNAVAILABLE');
    }
    const referenceId = String(rawRef || '').trim().toUpperCase();
    if (!/^INQ-\d{4}-[A-F0-9]{4,10}$/.test(referenceId)) {
      throw Errors.validation('Invalid inquiry reference identifier.');
    }
    const inquiryKey = `contact.inquiry.${referenceId}`;
    const existing = await this.prisma.systemConfig.findUnique({ where: { key: inquiryKey } });
    if (!existing) throw Errors.notFound(`Inquiry ${referenceId} not found.`);
    const value = (existing.valueJson ?? {}) as Record<string, unknown>;
    const replies = Array.isArray(value.replies) ? (value.replies as Array<Record<string, unknown>>) : [];
    const target = replies.find((r) => String(r?.id) === replyId);
    if (!target) throw Errors.notFound('Reply record not found.');
    if (target.sent === true) {
      return { success: true, referenceId, reply: target, duplicatePrevented: true, message: 'This reply was already sent.' };
    }
    const senderEmail = typeof value.senderEmail === 'string' ? value.senderEmail.trim() : '';
    const senderName = typeof value.senderName === 'string' ? value.senderName.trim() : 'Valued Visitor';
    const originalSubject = typeof value.subject === 'string' ? value.subject.trim() : 'Website Inquiry';
    const originalMessage = typeof value.message === 'string' ? value.message : '';
    const originalSubmittedAt = typeof value.submittedAt === 'string' ? value.submittedAt : existing.updatedAt.toISOString();
    const originalMessageId = typeof value.messageId === 'string' ? value.messageId : null;
    const replyMessage = typeof target.message === 'string' ? target.message : '';
    const replySubject = typeof target.subject === 'string' ? target.subject : '';
    const repliedByName = typeof target.repliedByName === 'string' ? target.repliedByName : 'Mafed Academy Admissions Team';

    const mailResult = this.mailer
      ? await this.mailer.sendContactInquiryReply({
          toEmail: senderEmail,
          recipientName: senderName,
          referenceId,
          originalSubject,
          originalMessage,
          originalSubmittedAt,
          originalMessageId,
          replySubject: replySubject || undefined,
          replyMessage,
          repliedByName,
          triggeredByUserId: session.userId,
        })
      : { sent: false, status: 'SMTP_NOT_CONFIGURED' as const, error: 'Mailer service unavailable.', replyToEmail: OFFICIAL_SCHOOL_EMAIL };

    const updatedReply = {
      ...target,
      sent: mailResult.sent,
      status: mailResult.status,
      messageId: mailResult.messageId || target.messageId || null,
      error: mailResult.error || null,
      retriedAt: new Date().toISOString(),
    };

    if (typeof (this.prisma as any).$transaction === 'function' && typeof (this.prisma as any).$queryRaw === 'function') {
      await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ value_json: any }>>`
          SELECT value_json FROM system_config WHERE key = ${inquiryKey} FOR UPDATE`;
        const latest = ((locked[0]?.value_json ?? value) || {}) as Record<string, unknown>;
        const list = Array.isArray(latest.replies) ? (latest.replies as Array<Record<string, unknown>>) : [];
        const nextList = list.map((r) => (String(r?.id) === replyId ? updatedReply : r));
        await tx.systemConfig.update({
          where: { key: inquiryKey },
          data: { valueJson: { ...latest, replies: nextList } as any },
        });
      });
    } else {
      const nextList = replies.map((r) => (String(r?.id) === replyId ? updatedReply : r));
      await this.prisma.systemConfig.update({
        where: { key: inquiryKey },
        data: { valueJson: { ...value, replies: nextList } as any },
      });
    }

    if (!mailResult.sent) {
      throw new HttpException(
        {
          success: false,
          code: 'EMAIL_DELIVERY_FAILED',
          referenceId,
          reply: updatedReply,
          message: `Retry failed for ${senderEmail} (${mailResult.error || mailResult.status}).`,
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
    return { success: true, referenceId, reply: updatedReply, message: `Reply accepted by mail server for ${senderEmail}.` };
  }

  /**
   * List all admission campaigns for Admissions/Registrar/Admin/Director management
   */
  @Get('campaigns')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_04, ActorCode.ACT_03)
  async listCampaigns() {
    const campaigns = await this.campaignService.listCampaigns();
    return {
      success: true,
      data: campaigns,
    };
  }

  /**
   * Create admission campaign (UC-05, BR-001) - Admission Officer (ACT-05) / Super Admin (ACT-01)
   */
  @Post('campaigns')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_04)
  async createCampaign(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.campaignService.createCampaign(body, session.userId);
  }

  /**
   * One-click toggle to turn admissions intake ON or OFF
   */
  @Post('campaigns/toggle')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_04)
  async toggleCampaign(
    @Body() body: { open?: boolean; campaignId?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.campaignService.toggleAdmissionsState({
      open: Boolean(body?.open),
      userId: session.userId,
      campaignId: body?.campaignId,
    });
  }

  /**
   * Public admission status endpoint
   * Reflects whether admissions are currently open or closed dynamically
   */
  @Get('status')
  @PublicRoute()
  @SkipSessionHydration()
  async getAdmissionStatus() {
    const [active, latestCampaign] = await Promise.all([
      this.campaignService.getActiveCampaign(),
      typeof (this.campaignService as any).getLatestCampaignSummary === 'function'
        ? (this.campaignService as any).getLatestCampaignSummary()
        : Promise.resolve(null),
    ]);
    return {
      isOpen: !!active,
      campaign: active,
      latestCampaign: active || latestCampaign || null,
      message: active
        ? `Admissions Open for ${active.name}`
        : 'Admissions are currently closed.',
    };
  }

  /**
   * Activate / Re-open admission campaign (Draft/Closed -> Active)
   */
  @Post('campaigns/:id/activate')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_04)
  async activateCampaign(
    @Param('id') campaignId: string,
    @CurrentSession() session: SmisSession,
  ) {
    await this.campaignService.activateCampaign(campaignId, session.userId);
    return { success: true, isOpen: true, message: 'Admission campaign activated successfully.' };
  }

  /**
   * Close active admission campaign (Active -> Closed)
   */
  @Post('campaigns/:id/close')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_04)
  async closeCampaign(
    @Param('id') campaignId: string,
    @CurrentSession() session: SmisSession,
  ) {
    await this.campaignService.closeCampaign(campaignId, session.userId);
    return { success: true, isOpen: false, message: 'Admission campaign closed successfully.' };
  }

  /**
   * Get active campaign for public applicant submission
   */
  @Get('campaigns/active')
  @PublicRoute()
  @SkipSessionHydration()
  async getActiveCampaign() {
    return await this.campaignService.getActiveCampaign();
  }

  /**
   * Submit admission application (UC-05, PR-03, TC-005)
   */
  @Post('applications')
  @PublicRoute()
  async submitApplication(
    @Body() body: any,
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    // Every public application goes through the paid-submission workflow (saved as a draft, registration fee
    // paid and verified, then submitted); the older direct-submission path is kept only for setups without it.
    if (this.workflowService) {
      return await this.workflowService.submitApplication(body, {
        userId: session?.userId,
        ipAddress: req?.ip,
        userAgent: req?.headers['user-agent'],
      });
    }
    const validated = SubmitAdmissionApplicationSchema.parse(body);
    return await this.applicationService.submitApplication(validated, session?.userId ?? '');
  }

  /**
   * Final submission of a saved application, after the registration fee is paid and verified by the server.
   * Public: the applicant proves ownership with the application email (header x-applicant-email).
   */
  @Post('applications/:applicationNumber/submit')
  @PublicRoute()
  async finalizeApplication(
    @Param('applicationNumber') applicationNumber: string,
    @Headers('x-applicant-email') email?: string,
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    if (!this.workflowService) throw Errors.illegalState('Application submission is not available.', 'WORKFLOW_UNAVAILABLE');
    return await this.workflowService.finalizeApplicationSubmission(applicationNumber, {
      email,
      userId: session?.actorCode === ActorCode.ACT_13 ? session.userId : undefined,
      ipAddress: req?.ip,
      userAgent: req?.headers['user-agent'],
    });
  }

  /** Discards a saved application whose registration fee was never paid (the applicant starts over). */
  @Post('applications/:applicationNumber/discard')
  @PublicRoute()
  async discardDraftApplication(
    @Param('applicationNumber') applicationNumber: string,
    @Headers('x-applicant-email') email?: string,
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    if (!this.workflowService) throw Errors.illegalState('Application submission is not available.', 'WORKFLOW_UNAVAILABLE');
    return await this.workflowService.discardDraftApplication(applicationNumber, {
      email,
      userId: session?.actorCode === ActorCode.ACT_13 ? session.userId : undefined,
      ipAddress: req?.ip,
    });
  }

  /** The applicant asks for the guardian's account invitation again (sent only to the guardian email on file). */
  @Post('applications/:applicationNumber/guardian-invitation')
  @PublicRoute()
  async resendGuardianInvitation(
    @Param('applicationNumber') applicationNumber: string,
    @Headers('x-applicant-email') email?: string,
    @CurrentSession() session?: SmisSession,
  ) {
    if (!this.workflowService) throw Errors.illegalState('Application submission is not available.', 'WORKFLOW_UNAVAILABLE');
    return await this.workflowService.resendApplicationGuardianInvitation(applicationNumber, {
      email,
      userId: session?.actorCode === ActorCode.ACT_13 ? session.userId : undefined,
    });
  }

  /**
   * Verify uploaded applicant document (UC-06, BR-031, UAT-01)
   */
  @Post('documents/:id/verify')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async verifyDocument(
    @Param('id') documentId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    await this.docVerificationService.verifyDocument({
      documentId,
      reviewerUserId: session.userId,
      notes: body?.notes,
      flagDismissalReason: body?.flagDismissalReason,
    });
    return {
      success: true,
      id: documentId,
      verificationStatus: 'Verified',
    };
  }

  /**
   * Reject uploaded applicant document with mandatory rejection reason (UAT-01)
   */
  @Post('documents/:id/reject')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async rejectDocument(
    @Param('id') documentId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const reason = String(body?.rejectionReason || body?.reason || '').trim();
    await this.docVerificationService.rejectDocument({
      documentId,
      reviewerUserId: session.userId,
      reason,
    });
    return {
      success: true,
      id: documentId,
      verificationStatus: 'Rejected',
      reason,
    };
  }

  /**
   * Record committee admission decision (UC-08, BR-010, UAT-01)
   */
  @Post('decisions')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async recordDecision(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const validated = AdmissionDecisionSchema.parse(body);
    return await this.decisionService.recordDecision(
      {
        applicationId: validated.applicationId,
        outcome: validated.outcome,
        reason: validated.reason,
      },
      session.userId,
    );
  }

  /**
   * Issue admission offer & atomic seat reservation (UC-09, IC-10, TC-010)
   */
  @Post('offers')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async issueOffer(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const validated = IssueOfferSchema.parse(body);
    const validityDays = validated.expiresAt
      ? Math.max(
          1,
          Math.ceil((new Date(validated.expiresAt).getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
        )
      : 7;
    return await this.reservationService.issueOffer(
      validated.applicationId,
      session.userId,
      validityDays,
    );
  }

  /**
   * Accept admission offer (UC-10, UC-11, BR-009)
   */
  @Post('offers/:id/accept')
  @RequireActor(ActorCode.ACT_13, ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  async acceptOffer(
    @Param('id') offerId: string,
    @CurrentSession() session: SmisSession,
  ) {
    const isStaff = (
      [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01] as string[]
    ).includes(session.actorCode);
    if (isStaff) {
      return await this.offerAcceptanceService.acceptOffer(offerId, session.userId, true);
    }
    return await this.offerAcceptanceService.acceptOffer(offerId, session.userId);
  }

  /**
   * Verify or reject prior institution clearance for a transfer record (BR-010, WF-02, TC-008)
   */
  @Post('transfers/:id/verify')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  async verifyTransferClearance(
    @Param('id') transferRecordId: string,
    @Body() body: { isApproved?: boolean; approved?: boolean; rejectionReason?: string; reason?: string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.transferVerificationService) {
      throw Errors.illegalState('Transfer verification service is unavailable.', 'SERVICE_UNAVAILABLE');
    }
    const isApproved = body?.isApproved ?? body?.approved;
    if (typeof isApproved !== 'boolean') {
      throw Errors.validation('isApproved boolean is required.');
    }
    await this.transferVerificationService.verifyClearance({
      transferRecordId,
      officerUserId: session.userId,
      isApproved,
      rejectionReason: body?.rejectionReason ?? body?.reason,
    });
    return {
      success: true,
      message: isApproved ? 'Transfer clearance verified.' : 'Transfer clearance rejected.',
    };
  }

  /**
   * Decline admission offer & release reserved seat (UC-10, IC-10)
   */
  @Post('offers/:id/decline')
  @RequireActor(ActorCode.ACT_13, ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  @HttpCode(HttpStatus.OK)
  async declineOffer(
    @Param('id') offerId: string,
    @Body() body: any,
    @CurrentSession() session?: SmisSession,
  ) {
    if (!session) {
      return await this.offerAcceptanceService.declineOffer(offerId, body?.reason);
    }
    const isStaff = (
      [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01] as string[]
    ).includes(session.actorCode);
    return await this.offerAcceptanceService.declineOffer(
      offerId,
      body?.reason,
      session.userId,
      isStaff,
    );
  }
}
