import {
  Body,
  Controller,
  Get,
  Headers,
  Optional,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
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

@Controller('admissions')
@UseGuards(SmisAuthzGuard)
export class AdmissionsController {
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
  ) {}

  /**
   * Inquiries sent through the public website contact form (POST /public/contact), newest first.
   * Read-only: the form already e-mails each inquiry to the school inbox with reply-to set to the
   * sender, so replies are written from that mailbox. Search covers reference, name, e-mail and subject.
   */
  @Get('inquiries')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async listContactInquiries(
    @Query('q') q?: string,
    @Query('take') takeRaw?: string,
    @Query('skip') skipRaw?: string,
  ) {
    if (!this.prisma) {
      throw Errors.illegalState('Inquiry records are unavailable.', 'INQUIRIES_UNAVAILABLE');
    }
    const pageSize = Math.min(Math.max(Number(takeRaw) || 25, 1), 100);
    const skip = Math.max(Number(skipRaw) || 0, 0);
    const term = typeof q === 'string' ? q.trim().slice(0, 80) : '';
    const where = {
      category: 'ContactInquiries',
      key: { startsWith: 'contact.inquiry.' },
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
        return {
          referenceId: str(v.referenceId) || r.key.replace('contact.inquiry.', ''),
          senderName: str(v.senderName),
          senderEmail: str(v.senderEmail),
          subject: str(v.subject),
          message: str(v.message),
          deliveryStatus: str(v.status),
          destinationEmail: str(v.destinationEmail),
          submittedAt: str(v.submittedAt) || r.updatedAt.toISOString(),
        };
      }),
    };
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
