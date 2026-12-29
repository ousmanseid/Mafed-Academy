import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ActorCode,
  ConfirmOfficialEnrollmentSchema,
  Errors,
  ReturningStudentRegistrationSchema,
  StreamPreferenceSchema,
} from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { RegistrarEnrollmentService } from './registrar-enrollment.service.js';
import { ReturningStudentService } from './returning-student.service.js';
import { StreamPlacementService } from './stream-placement.service.js';
import { SectionPlacementService } from './section-placement.service.js';
import { StudentLifecycleService } from './student-lifecycle.service.js';
import { StudentArchiveService } from './student-archive.service.js';

@Controller('students')
@UseGuards(SmisAuthzGuard)
export class StudentLifecycleController {
  constructor(
    private readonly enrollmentService: RegistrarEnrollmentService,
    private readonly returningService: ReturningStudentService,
    private readonly streamService: StreamPlacementService,
    private readonly sectionService: SectionPlacementService,
    private readonly lifecycleService: StudentLifecycleService,
    private readonly archiveService: StudentArchiveService,
  ) { }

  /**
   * Confirm official enrollment of accepted applicant (UC-13, BR-002, IC-01, TC-011)
   */
  @Post('enrollment/confirm')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async confirmEnrollment(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const validated = ConfirmOfficialEnrollmentSchema.parse(body);
    return await this.enrollmentService.confirmEnrollment({
      applicationId: validated.applicationId,
      academicYearId: validated.academicYearId,
      gradeId: validated.gradeId,
      streamId: validated.streamId,
      sectionId: validated.sectionId,
      enrolledByUserId: session.userId,
    });
  }

  /**
   * Re-enroll returning student for a new academic year (WF-03, BR-003, TC-012)
   */
  @Post('enrollment/returning')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async reEnrollReturning(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const validated = ReturningStudentRegistrationSchema.parse(body);
    return await this.returningService.reEnrollStudent({
      studentId: validated.studentId,
      targetAcademicYearId: validated.academicYearId,
      targetGradeId: validated.targetGradeId,
      targetStreamId: validated.targetStreamId,
      enrolledByUserId: session.userId,
    });
  }

  /**
   * Record stream preferences for Grade 11/12 (WF-04, BR-011)
   */
  @Post('stream-preference')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03)
  async recordStreamPreference(@Body() body: any, @CurrentSession() session?: SmisSession) {
    const validated = StreamPreferenceSchema.parse(body);
    return await this.streamService.recordPreferences(validated, session?.userId);
  }

  /**
   * Officially assign stream to student enrollment (WF-04, BR-011, TC-013)
   */
  @Post('stream-assign')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async assignStream(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.streamService.assignStream({
      studentId: body.studentId,
      academicYearId: body.academicYearId,
      streamId: body.streamId,
      assignedByUserId: session.userId,
      reason: body.reason,
    });
  }

  /**
   * Assign student to section with IC-07 capacity check (UC-14, TC-014)
   */
  @Post('section-assign')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async assignSection(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.sectionService.assignSection({
      studentId: body.studentId,
      academicYearId: body.academicYearId,
      sectionId: body.sectionId,
      assignedByUserId: session.userId,
      actorCode: session.actorCode,
    });
  }

  /**
   * Transition student lifecycle status (WF-18, BR-012, TC-015)
   */
  @Post(':id/status')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async transitionStatus(
    @Param('id') studentId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (['Withdrawn', 'Transferred_Out', 'Graduated'].includes(body?.targetStatus)) {
      throw Errors.conflict('A transfer, withdrawal or graduation needs the Director\'s approval. Open a case for it.', 'APPROVAL_REQUIRED');
    }
    return await this.lifecycleService.transitionStatus({
      studentId,
      targetStatus: body.targetStatus,
      actorUserId: session.userId,
      actorCode: session.actorCode,
      reason: body.reason,
      suspensionEndDate: body.suspensionEndDate ? new Date(body.suspensionEndDate) : undefined,
    });
  }

  /**
   * Export complete immutable student academic portfolio (IC-01, BR-029)
   */
  @Get(':id/portfolio')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_03)
  async getStudentHistoricalPortfolio(
    @Param('id') studentId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.archiveService.getStudentHistoricalPortfolio(studentId, session.userId);
  }

  /**
   * Hard delete student record - strictly blocked per IC-01
   */
  @Delete(':id')
  @HttpCode(HttpStatus.CONFLICT)
  async deleteStudent(@Param('id') studentId: string) {
    return await this.archiveService.deleteStudent(studentId);
  }
}
