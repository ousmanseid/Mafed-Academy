import {
  Body,
  Controller,
  Delete,
  Get,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { PrismaService } from '../database/prisma.service.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { assertTeacherSectionScope, isAssignmentScopedActor } from '../auth/teacher-assignment-scope.js';
import {
  AssessmentWeightingService,
  type CreateAssessmentComponentDto,
} from './assessment-weighting.service.js';
import { GradeScaleService } from './grade-scale.service.js';
import { ExaminationSetupService, type CreateExaminationDto } from './examination-setup.service.js';
import {
  MarkEntryService,
  type SaveDraftMarksDto,
  type SubmitMarksForReviewDto,
} from './mark-entry.service.js';
import {
  MarkVerificationService,
  type ReviewSubjectMarksDto,
  type ReviewGradeMarksDto,
} from './mark-verification.service.js';
import {
  MarksLockService,
  type PublishExaminationResultsDto,
} from './marks-lock.service.js';
import {
  MarksAuditAdjustmentService,
  type CreateCorrectionRequestDto,
  type ReviewCorrectionRequestDto,
} from './marks-audit-adjustment.service.js';
import { StudentReportCardService } from './student-report-card.service.js';
import { ConsolidatedResultsService } from './consolidated-results.service.js';
import { YearResultsService } from './year-results.service.js';

@Controller('examinations')
@UseGuards(SmisAuthzGuard)
export class ExaminationsController {
  constructor(
    private readonly assessmentWeighting: AssessmentWeightingService,
    private readonly gradeScale: GradeScaleService,
    private readonly markEntry: MarkEntryService,
    private readonly markVerification: MarkVerificationService,
    private readonly marksLock: MarksLockService,
    private readonly marksAdjustment: MarksAuditAdjustmentService,
    private readonly reportCardService: StudentReportCardService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly examSetupService?: ExaminationSetupService,
    @Optional() private readonly consolidated?: ConsolidatedResultsService,
    @Optional() private readonly yearResults?: YearResultsService,
  ) {}

  private get examSetup(): ExaminationSetupService {
    if (!this.examSetupService) throw Errors.internal('Examination setup service unavailable.');
    return this.examSetupService;
  }

  /**
   * Marks are always recorded under the caller's own employee profile; a client-supplied
   * employeeId is never trusted (prevents acting on another teacher's assignment).
   */
  private async resolveSessionEmployeeId(session: SmisSession): Promise<string> {
    if (!this.prisma) {
      throw Errors.forbidden('Employee context is unavailable.', 'TEACHER_EMPLOYEE_NOT_FOUND');
    }
    const employee = await this.prisma.employee.findUnique({
      where: { personId: session.personId },
      select: { id: true },
    });
    if (!employee) {
      throw Errors.forbidden('No active employee profile is linked to this account.', 'TEACHER_EMPLOYEE_NOT_FOUND');
    }
    return employee.id;
  }

  /** Teachers reach a student's marks only through a section they actively teach (BR-017). */
  private async assertTeacherEnrollmentScope(enrollmentId: string, session: SmisSession, subjectId?: string) {
    if (!this.prisma || !isAssignmentScopedActor(session)) return;
    const enrollment = await this.prisma.studentEnrollment.findUnique({
      where: { id: enrollmentId },
      select: { sectionId: true },
    });
    if (!enrollment?.sectionId) {
      throw Errors.notFound('Enrollment not found.');
    }
    await assertTeacherSectionScope(this.prisma, session, { sectionId: enrollment.sectionId, subjectId });
  }

  private async assertEnrollmentAccess(enrollmentId: string, session?: SmisSession) {
    if (!session || !this.prisma) return;
    if (isAssignmentScopedActor(session)) {
      await this.assertTeacherEnrollmentScope(enrollmentId, session);
      return;
    }
    if (session.actorCode === ActorCode.ACT_11) {
      const enrollment = await this.prisma.studentEnrollment.findUnique({
        where: { id: enrollmentId },
        include: {
          student: {
            include: { person: { include: { userAccount: { select: { id: true } } } } },
          },
        },
      });
      if (!enrollment || enrollment.student.person.userAccount?.id !== session.userId) {
        throw Errors.forbidden('Students may only access their own academic results.');
      }
    } else if (session.actorCode === ActorCode.ACT_12) {
      const enrollment = await this.prisma.studentEnrollment.findUnique({
        where: { id: enrollmentId },
        select: { studentId: true },
      });
      if (!enrollment) {
        throw Errors.notFound('Enrollment not found.');
      }
      const link = await this.prisma.parentStudentLink.findFirst({
        where: {
          studentId: enrollment.studentId,
          verificationStatus: 'Verified',
          academicAccess: true,
          guardian: { person: { userAccount: { id: session.userId } } },
        },
      });
      if (!link) {
        throw Errors.forbidden('Parents may only view academic results for verified linked students.');
      }
    }
  }

  /**
   * Retrieve active institutional grade scale boundaries
   */
  /** Examination configuration: list exams, terms (with semester) and grades for an academic year. */
  @Get('setup')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_09)
  async listExaminationSetup(@Query('academicYearId') academicYearId?: string) {
    return await this.examSetup.list(academicYearId);
  }

  @Post('setup')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02)
  async createExamination(@Body() dto: CreateExaminationDto, @CurrentSession() session: SmisSession) {
    return await this.examSetup.create(dto, session.userId);
  }

  @Patch('setup/:id/status')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02)
  async updateExaminationStatus(
    @Param('id') id: string,
    @Body() body: { status: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.examSetup.updateStatus(id, body?.status, session.userId);
  }

  /** Which assessments an examination uses (Test, Assignment, Final Examination). */
  @Patch('setup/:id/assessments')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02)
  async setExaminationAssessments(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { assessments?: unknown },
    @CurrentSession() session: SmisSession,
  ) {
    return { success: true, data: await this.examSetup.setAssessments(id, body?.assessments, session.userId) };
  }

  /** Mark Submission: mark-entry periods per assessment type (Test, Assignment, Final) with start and end times. */
  @Put('setup/:id/entry-windows')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02)
  async setEntryWindows(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @CurrentSession() session: SmisSession,
  ) {
    return { success: true, data: await this.examSetup.setEntryWindows(id, body, session.userId) };
  }

  @Get('grade-scale')
  getGradeScale() {
    return this.gradeScale.getGradeBands();
  }

  /**
   * Create an assessment component (MOD-08, BR-004)
   */
  @Post('components')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_09)
  async createComponent(
    @Body() dto: CreateAssessmentComponentDto,
    @CurrentSession() session: SmisSession,
  ) {
    if (session.actorCode === ActorCode.ACT_09) {
      await this.assessmentWeighting.assertDepartmentHeadComponentScope(session.userId, dto?.subjectId);
    }
    return await this.assessmentWeighting.createComponent(dto, session.userId);
  }

  @Post('components/preset')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_09)
  async applyComponentPreset(
    @Body() body: { examinationId: string; subjectId?: string; testMax?: number; assignmentMax?: number },
    @CurrentSession() session: SmisSession,
  ) {
    let departmentId: string | undefined;
    if (session.actorCode === ActorCode.ACT_09) {
      departmentId = body?.subjectId
        ? await this.assessmentWeighting.assertDepartmentHeadComponentScope(session.userId, body.subjectId)
        : await this.assessmentWeighting.resolveDepartmentHeadDepartmentId(session.userId);
    }
    return await this.examSetup.applyStandardComponentPreset({ ...body, departmentId }, session.userId);
  }

  /**
   * Validate subject 100% component weighting
   */
  @Get('components/validate')
  async validateWeighting(
    @Query('examinationId') examinationId: string,
    @Query('subjectId') subjectId: string,
  ) {
    return await this.assessmentWeighting.validateSubjectWeighting(examinationId, subjectId);
  }

  /**
   * Delete an assessment component
   */
  @Delete('components/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02)
  async deleteComponent(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.assessmentWeighting.deleteComponent(id, session.userId);
  }

  /**
   * Save draft marks for a component (TC-032, TC-034)
   */
  @Post('marks/draft')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  async saveDraftMarks(
    @Body() dto: SaveDraftMarksDto,
    @CurrentSession() session: SmisSession,
  ) {
    const employeeId = await this.resolveSessionEmployeeId(session);
    return await this.markEntry.saveDraftMarks({ ...dto, employeeId }, session.userId);
  }

  /**
   * Submit marks for Department Head review (WF-07, EV-05)
   */
  @Post('marks/submit')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  async submitMarks(
    @Body() dto: SubmitMarksForReviewDto,
    @CurrentSession() session: SmisSession,
  ) {
    const employeeId = await this.resolveSessionEmployeeId(session);
    return await this.markEntry.submitMarksForReview({ ...dto, employeeId }, session.userId);
  }

  /**
   * Tier 1: Department Head review of subject marks (BR-018, IC-05, TC-037)
   */
  @Post('marks/review/department')
  @RequireActor(ActorCode.ACT_09)
  async reviewDepartmentMarks(
    @Body() dto: ReviewSubjectMarksDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.markVerification.reviewDepartmentSubjectMarks(dto, session.userId);
  }

  /**
   * Tier 2: Head of Grade review of grade marks (BR-018, IC-05, TC-033)
   */
  @Post('marks/review/grade')
  @RequireActor(ActorCode.ACT_10)
  async reviewGradeMarks(
    @Body() dto: ReviewGradeMarksDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.markVerification.reviewHeadOfGradeMarks(dto, session.userId);
  }

  /**
   * Retrieve mark submission details and approval trail
   */
  @Get('marks/submissions/:id')
  @RequireActor(
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
  )
  async getSubmissionDetails(@Param('id') id: string, @CurrentSession() session?: SmisSession) {
    // A whole section's marks: mark-approval staff, or a teacher assigned to that section and subject.
    const submission = await this.markVerification.getSubmissionApprovals(id);
    if (this.prisma && isAssignmentScopedActor(session)) {
      await assertTeacherSectionScope(this.prisma, session, {
        sectionId: (submission as any).sectionId,
        subjectId: (submission as any).subjectId,
      });
    }
    return submission;
  }

  /**
   * Registrar final-approval queue: packages per examination and section with each subject's status.
   */
  @Get('results/packages')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async listPublicationPackages(
    @Query('academicYearId') academicYearId?: string,
    @Query('examinationId') examinationId?: string,
  ) {
    return await this.marksLock.listPublicationPackages({ academicYearId, examinationId });
  }

  @Get('results/packages/:markSubmissionId/lines')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async getPackageLines(@Param('markSubmissionId') markSubmissionId: string) {
    return await this.marksLock.getPackageLines(markSubmissionId);
  }

  /**
   * The academic-year results table of a grade for the Registrar: subjects of each student with First Semester,
   * Second Semester and Average, totals, averages and ranks (section and grade). Includes marks the Head of Grade
   * has received but the Registrar has not yet published (flagged pending), and previous-school marks by origin.
   */
  @Get('results/year')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getYearResults(
    @Query('gradeId') gradeId: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('sectionId') sectionId?: string,
  ) {
    const uuid = /^[0-9a-f-]{36}$/i;
    if (!gradeId || !uuid.test(gradeId)) throw Errors.validation('gradeId is required.');
    if (academicYearId && !uuid.test(academicYearId)) throw Errors.validation('academicYearId must be a UUID.');
    if (sectionId && !uuid.test(sectionId)) throw Errors.validation('sectionId must be a UUID.');
    const yearId = academicYearId || (await this.yearResults!.currentYearId());
    const [table, years] = await Promise.all([this.yearResults!.build(yearId, gradeId, true), this.yearResults!.yearsForGrade(gradeId)]);
    return { success: true, data: { ...this.yearResults!.slice(table, { sectionId: sectionId || null }), years } };
  }

  /** Examinations of a grade (and year) with their semester, for the Registrar's consolidated results view. */
  @Get('results/consolidated/examinations')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async listConsolidatedExaminations(@Query('gradeId') gradeId: string, @Query('academicYearId') academicYearId?: string) {
    if (!gradeId) throw Errors.validation('gradeId is required.');
    return await this.consolidated!.listExaminations(gradeId, academicYearId || undefined);
  }

  /**
   * Consolidated class results for the Registrar: every student × registered course with approval status,
   * component marks, totals and the overall semester rank; plus which sections are ready to publish.
   */
  @Get('results/consolidated')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async getConsolidatedResults(@Query('examinationId') examinationId: string, @Query('sectionId') sectionId?: string) {
    return await this.consolidated!.build(String(examinationId ?? ''), { sectionId: sectionId || null });
  }

  /**
   * Registrar returns an incorrect Head-of-Grade-approved package to the Department Head.
   */
  @Post('results/return')
  @RequireActor(ActorCode.ACT_04)
  async returnResults(
    @Body() body: { markSubmissionId: string; comments: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.markVerification.registrarReturn(body?.markSubmissionId, session.userId, body?.comments);
  }

  /**
   * Officially publish approved results (BR-019, IC-06, EV-06)
   */
  @Post('results/publish')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02)
  async publishResults(
    @Body() dto: PublishExaminationResultsDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.marksLock.publishExaminationResults(dto, session.userId);
  }

  /**
   * Get student published results
   */
  @Get('results/student/:enrollmentId')
  @RequireActor(
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_08,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
  )
  async getStudentPublishedResults(
    @Param('enrollmentId') enrollmentId: string,
    @Query('examinationId') examinationId?: string,
    @CurrentSession() session?: SmisSession,
  ) {
    await this.assertEnrollmentAccess(enrollmentId, session);
    return await this.marksLock.getStudentPublishedResults(enrollmentId, examinationId);
  }

  /**
   * Submit post-publication correction request (WF-16, BR-020)
   */
  @Post('corrections/request')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_04, ActorCode.ACT_02)
  async requestCorrection(
    @Body() dto: CreateCorrectionRequestDto,
    @CurrentSession() session: SmisSession,
  ) {
    // Teachers may petition only for students and subjects they teach (BR-017).
    await this.assertTeacherEnrollmentScope(dto?.studentEnrollmentId, session, dto?.subjectId);
    return await this.marksAdjustment.requestCorrection(dto, session.userId);
  }

  /**
   * Review post-publication correction petition (WF-16)
   */
  @Put('corrections/:id/review')
  @RequireActor(ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async reviewCorrection(
    @Param('id') id: string,
    @Body() body: { decision: 'Approved' | 'Rejected'; reviewReason?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.marksAdjustment.reviewCorrectionRequest(
      {
        requestId: id,
        decision: body.decision,
        reviewReason: body.reviewReason,
      },
      session.userId,
    );
  }

  /**
   * Publish revised results version N+1 following approved correction (PR-05, IC-06, EV-06)
   */
  @Post('corrections/:id/publish')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02)
  async publishRevision(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.marksAdjustment.publishCorrectionRevision(id, session.userId);
  }

  /**
   * Generate official academic report card (UC-33, TC-036)
   */
  @Get('report-card/:enrollmentId/:examinationId')
  @RequireActor(
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_08,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_01,
  )
  async getReportCard(
    @Param('enrollmentId') enrollmentId: string,
    @Param('examinationId') examinationId: string,
    @CurrentSession() session?: SmisSession,
  ) {
    await this.assertEnrollmentAccess(enrollmentId, session);
    return await this.reportCardService.generateReportCard(enrollmentId, examinationId);
  }
}
