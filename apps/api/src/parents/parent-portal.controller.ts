import {
  Body,
  Controller,
  Get,
  Optional,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import {
  ActorCode,
  ParentLinkRequestSchema,
  VerifyParentLinkSchema,
} from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { GuardianProfileService } from './guardian-profile.service.js';
import { ParentStudentLinkService } from './parent-student-link.service.js';
import { PrimaryContactService } from './primary-contact.service.js';
import { GuardianManagementService } from './guardian-management.service.js';
import { ChildContextGuard, type ChildContext } from './guards/child-context.guard.js';

@Controller('parents')
@UseGuards(SmisAuthzGuard)
export class ParentPortalController {
  constructor(
    private readonly profileService: GuardianProfileService,
    private readonly linkService: ParentStudentLinkService,
    private readonly primaryContactService: PrimaryContactService,
    @Optional() private readonly guardianMgmt?: GuardianManagementService,
  ) {}

  /**
   * Full live Guardian Portal overview, wards, courses, numerical results, attendance, and finance (ACT-12, IC-04)
   */
  @Get('portal')
  @RequireActor(ActorCode.ACT_12)
  async getPortalOverview(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
  ) {
    if (!this.guardianMgmt) {
      return await this.profileService.getGuardianChildren(
        (await this.profileService.getOrCreateGuardianForPerson(session.personId)).id,
      );
    }
    const [payload, pendingApplications] = await Promise.all([
      this.guardianMgmt.getGuardianPortalPayload(session, studentId),
      // Admission applications naming this guardian that have not become a registered student yet.
      this.guardianMgmt.listGuardianApplications(session.personId),
    ]);
    return payload && typeof payload === 'object' ? { ...payload, pendingApplications } : payload;
  }

  /**
   * Persist Guardian Portal actions (absence explanation notes, teacher inquiries, tuition deposit slips)
   */
  @Post('portal-actions')
  @RequireActor(ActorCode.ACT_12)
  async submitPortalAction(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.guardianMgmt) {
      throw new Error('GuardianManagementService unavailable');
    }
    return await this.guardianMgmt.submitGuardianPortalAction(session, body);
  }

  /**
   * Get logged-in guardian profile (MOD-05)
   */
  @Get('profile')
  @RequireActor(ActorCode.ACT_12)
  async getProfile(@CurrentSession() session: SmisSession) {
    return await this.profileService.getOrCreateGuardianForPerson(session.personId);
  }

  /**
   * Update guardian profile and notification preferences (BR-013)
   */
  @Put('profile')
  @RequireActor(ActorCode.ACT_12)
  async updateProfile(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const guardian = await this.profileService.getOrCreateGuardianForPerson(session.personId);
    return await this.profileService.updateGuardianProfile(guardian.id, body, session.userId);
  }

  /**
   * List all linked children with verification status (IC-04, UC-17)
   */
  @Get('children')
  @RequireActor(ActorCode.ACT_12)
  async getChildren(@CurrentSession() session: SmisSession) {
    return await this.profileService.getChildrenOfPerson(session.personId);
  }

  /**
   * Request parent-student link using student permanent ID (UC-17, WF-08)
   */
  @Post('link-request')
  @RequireActor(ActorCode.ACT_12)
  async requestLink(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const validated = ParentLinkRequestSchema.parse(body);
    // Only a file the guardian uploaded: another person's file id must not become readable through this request.
    const fileIds = [validated.legalDocumentFileId, validated.verificationDocumentFileId].filter((id): id is string => Boolean(id));
    if (fileIds.length > 0) await this.linkService.assertOwnUploads(fileIds, session.userId);
    const guardian = await this.profileService.getOrCreateGuardianForPerson(session.personId);
    return await this.linkService.requestLink({
      guardianId: guardian.id,
      studentCode: validated.studentCode,
      relationshipType: validated.relationshipType,
      verificationDocumentFileId: validated.verificationDocumentFileId,
      legalDocumentFileId: validated.legalDocumentFileId || validated.verificationDocumentFileId,
      isPrimary: validated.isPrimary,
      remarks: validated.remarks,
    });
  }

  /**
   * Officially verify or reject parent link (Registrar / Director) (UC-18, WF-08, TC-018)
   */
  @Post('links/verify')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async verifyLink(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const validated = VerifyParentLinkSchema.parse(body);
    return await this.linkService.verifyLink({
      linkId: validated.linkId,
      decision: validated.decision,
      verifiedByUserId: session.userId,
      academicAccess: validated.academicAccess,
      financialAccess: validated.financialAccess,
      notificationAccess: validated.notificationAccess,
      rejectionReason: validated.rejectionReason,
    });
  }

  /**
   * Revoke existing parent link (Registrar / Director) (WF-08, IC-04)
   */
  @Post('links/:id/revoke')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async revokeLink(
    @Param('id') linkId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.linkService.revokeLink(linkId, session.userId, body.reason);
  }

  /**
   * Designate primary financial payer or emergency contact (BR-013)
   */
  @Post('primary-contact')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async setPrimaryContact(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.primaryContactService.setPrimaryContact({
      studentId: body.studentId,
      guardianId: body.guardianId,
      contactType: body.contactType,
      actorUserId: session.userId,
      actorCode: session.actorCode,
    });
  }

  /**
   * Child overview protected by ChildContextGuard (SC-07, SC-08, UC-19)
   */
  @Get('children/:studentId/overview')
  @RequireActor(ActorCode.ACT_12)
  @UseGuards(ChildContextGuard)
  async getChildOverview(@Req() req: any) {
    const childContext: ChildContext = req.childContext;
    return {
      studentId: childContext.studentId,
      academicAccessGranted: childContext.academicAccess,
      financialAccessGranted: childContext.financialAccess,
      notificationAccessGranted: childContext.notificationAccess,
      status: 'VERIFIED_CHILD_ACTIVE',
    };
  }
}
