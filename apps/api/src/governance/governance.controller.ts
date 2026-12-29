import {
  Optional,
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import {
  InstitutionalPolicyService,
  type ScheduleMeetingDto,
  type RecordGovernanceDecisionDto,
} from './institutional-policy.service.js';
import {
  DisciplinaryCaseService,
  type RecordDisciplinaryCaseDto,
  type DisciplinarySeverity,
  type DisciplinaryStatus,
} from './disciplinary-case.service.js';
import {
  AccountRestrictionService,
  type ApplyAccountRestrictionDto,
  type SubmitAppealDto,
  type ReviewAppealDto,
} from './account-restriction.service.js';

/**
 * Enterprise Governance & Disciplinary Controller (MOD-11, UC-40, UC-48)
 * Source Authority: ARCHITECTURE.md, WF-10, WF-14, WF-17, TC-058, SC-06, SC-07
 */
@Controller('governance')
@UseGuards(SmisAuthzGuard)
export class GovernanceController {
  constructor(
    private readonly policyService: InstitutionalPolicyService,
    private readonly disciplinaryService: DisciplinaryCaseService,
    private readonly restrictionService: AccountRestrictionService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  // ==========================================
  // GOVERNANCE MEETINGS (WF-14, ACT-15, SC-07)
  // ==========================================

  @Post('meetings')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_15, ActorCode.ACT_01)
  async scheduleMeeting(
    @Body() dto: ScheduleMeetingDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.policyService.scheduleMeeting(dto, session.userId);
  }

  @Get('meetings')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_15,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_04,
  )
  async listMeetings(@Query('status') status?: string) {
    return await this.policyService.listMeetings(status);
  }

  @Get('meetings/:id')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_15,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
  )
  async getMeetingById(@Param('id', ParseUUIDPipe) id: string) {
    return await this.policyService.getMeetingById(id);
  }

  @Post('meetings/:id/close')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_15, ActorCode.ACT_01)
  async closeMeeting(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('quorumNote') quorumNote: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.policyService.closeMeeting(id, session.userId, quorumNote);
  }

  // ==========================================
  // GOVERNANCE DECISIONS (TC-058, ACT-15)
  // ==========================================

  @Post('decisions')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_15, ActorCode.ACT_01)
  async recordDecision(
    @Body() dto: RecordGovernanceDecisionDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.policyService.recordDecision(dto, session.userId);
  }

  @Get('decisions')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_15,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_04,
  )
  async getDecisionsForEntity(
    @Query('targetEntityType') targetEntityType: string,
    @Query('targetEntityId') targetEntityId: string,
  ) {
    return await this.policyService.getDecisionsForEntity(targetEntityType, targetEntityId);
  }

  // ==========================================
  // DISCIPLINARY CASES (MOD-11, WF-17, UC-40)
  // ==========================================

  @Post('disciplinary-cases')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_01,
  )
  async recordDisciplinaryCase(
    @Body() dto: RecordDisciplinaryCaseDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.disciplinaryService.recordCase(dto, session.userId);
  }

  @Post('disciplinary-cases/:id/transition')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_01,
  )
  async transitionDisciplinaryStatus(
    @Param('id', ParseUUIDPipe) caseId: string,
    @Body('newStatus') newStatus: DisciplinaryStatus,
    @Body('notes') notes: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.disciplinaryService.transitionStatus(
      { caseId, newStatus, notes },
      session.userId,
    );
  }

  @Get('disciplinary-cases/:id')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_01,
  )
  async getDisciplinaryCaseById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session?: SmisSession,
  ) {
    const found: any = await this.disciplinaryService.getCaseById(id);
    if (!(await this.mayReadCasesOf(found?.studentId, session))) {
      throw Errors.notFound(`Disciplinary case ${id} not found.`);
    }
    return found;
  }

  /** Staff read every case; students only their own, parents only a verified, academically-linked child's. */
  private async mayReadCasesOf(studentId: string | undefined, session?: SmisSession): Promise<boolean> {
    const held = new Set<string>([session?.actorCode ?? '', ...(session?.roles ?? [])]);
    const staff = [ActorCode.ACT_01, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_09, ActorCode.ACT_10];
    if (staff.some((a) => held.has(a))) return true;
    if (!this.prisma || !session || !studentId) return false;
    if (held.has(ActorCode.ACT_11)) {
      const own = await this.prisma.student.count({
        where: { id: studentId, person: { userAccount: { is: { id: session.userId } } } },
      });
      if (own > 0) return true;
    }
    if (!held.has(ActorCode.ACT_12)) return false;
    const links = await this.prisma.parentStudentLink.count({
      where: {
        studentId,
        verificationStatus: 'Verified',
        academicAccess: true,
        isActive: true,
        guardian: { person: { userAccount: { is: { id: session.userId } } } },
      },
    });
    return links > 0;
  }

  @Get('disciplinary-cases')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_15,
    ActorCode.ACT_01,
  )
  async listDisciplinaryCases(
    @Query('academicYearId') academicYearId?: string,
    @Query('severity') severity?: DisciplinarySeverity,
    @Query('status') status?: DisciplinaryStatus,
  ) {
    return await this.disciplinaryService.listCases({
      academicYearId,
      severity,
      status,
    });
  }

  @Get('disciplinary-cases/student/:studentId')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_04,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_01,
  )
  async listStudentDisciplinaryCases(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @CurrentSession() session?: SmisSession,
  ) {
    if (!(await this.mayReadCasesOf(studentId, session))) throw Errors.notFound('The requested resource was not found.');
    return await this.disciplinaryService.listStudentCases(studentId);
  }

  // ==========================================
  // ACCOUNT RESTRICTIONS (WF-10, TC-058, EV-13)
  // ==========================================

  @Post('restrictions')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_01)
  async applyRestriction(
    @Body() dto: ApplyAccountRestrictionDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.restrictionService.applyRestriction(dto, session.userId);
  }

  /** Any account can be restricted, so any account may appeal; the service accepts only the caller's own restriction. */
  @Post('restrictions/appeal')
  async submitAppeal(
    @Body() dto: SubmitAppealDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.restrictionService.submitAppeal(dto, session.userId);
  }

  @Post('restrictions/reviews/:reviewId/determine')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_01)
  async reviewAppeal(
    @Param('reviewId', ParseUUIDPipe) reviewId: string,
    @Body() body: { outcome: 'Upheld' | 'Restored'; decisionNotes?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.restrictionService.reviewAppeal(
      {
        reviewId,
        outcome: body.outcome,
        decisionNotes: body.decisionNotes,
      },
      session.userId,
    );
  }

  @Get('restrictions/user/:userId')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_04,
    ActorCode.ACT_14,
  )
  async checkUserRestriction(@Param('userId', ParseUUIDPipe) userId: string) {
    return await this.restrictionService.hasActiveRestriction(userId);
  }

  @Get('restrictions')
  @RequireActor(
    ActorCode.ACT_03,
    ActorCode.ACT_01,
    ActorCode.ACT_02,
    ActorCode.ACT_04,
    ActorCode.ACT_14,
  )
  async listRestrictions(@Query('userId') userId?: string) {
    return await this.restrictionService.listRestrictions(userId);
  }
}
