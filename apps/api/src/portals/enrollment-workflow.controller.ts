import {
  Delete,
  Body,
  Headers,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { EnrollmentWorkflowService } from './enrollment-workflow.service.js';
import { AcademicRecordsService } from './academic-records.service.js';
import { StudentAcademicResultsService } from './student-academic-results.service.js';
import { YearResultsService } from '../examinations/year-results.service.js';
import { StudentCourseManagementService } from './student-course-management.service.js';
import { StudentPortalService } from './student-portal.service.js';
import { normalizePhoneOnWrite } from '../common/phone-input.js';

/** Registrar edits store the student's phone in international form; an empty value clears it. */
function withNormalizedStudentPhone(body: any): any {
  if (!body || body.phone === undefined || body.phone === null) return body;
  return { ...body, phone: normalizePhoneOnWrite(body.phone, { label: 'Student phone number' }) };
}

/**
 * Who may record an admission workflow decision (verify, approve, reject, waitlist, request correction,
 * remark). Mirrors the staff actors of PATCH /admissions/applications' @RequireActor list. RESUBMIT is the
 * applicant's own correction and stays open (the service enforces the NeedsCorrection state and, for a
 * signed-in applicant, ownership); every other action needs one of these staff sessions. Without this,
 * the public PATCH /admissions/applications/:id/status let any signed-in actor (e.g. a student or parent),
 * and the root PATCH let an applicant (ACT-13), approve or reject applications.
 */
export const ADMISSION_DECISION_ACTORS: readonly string[] = [
  ActorCode.ACT_05,
  ActorCode.ACT_04,
  ActorCode.ACT_02,
  ActorCode.ACT_01,
];

export function assertAdmissionWorkflowActionAllowed(action: unknown, session?: SmisSession): void {
  if (String(action || '').toUpperCase() === 'RESUBMIT') return;
  if (!session) {
    throw Errors.unauthorized('Admission staff authentication is required for this decision.');
  }
  if (!ADMISSION_DECISION_ACTORS.includes(session.actorCode)) {
    throw Errors.forbidden('Your role is not authorized to record admission decisions.');
  }
}

@Controller('admissions')
@UseGuards(SmisAuthzGuard)
export class AdmissionsWorkflowController {
  constructor(private readonly workflow: EnrollmentWorkflowService) {}

  @PublicRoute()
  @Get('applications')
  async getOrTrackApplications(
    @Query('code') code?: string,
    @Query('trackingCode') trackingCode?: string,
    @Query('status') status?: string,
    @Query('pathway') pathway?: string,
    @Query('search') search?: string,
    @CurrentSession() session?: SmisSession,
    @Headers('x-applicant-email') email?: string,
  ) {
    const queryCode = (code || trackingCode || '').trim();
    if (queryCode) {
      return await this.workflow.trackByApplicationNumber(queryCode, session, email);
    }

    if (!session) {
      throw Errors.unauthorized('Please provide an application tracking code or sign in.');
    }

    const allowedRoles: string[] = [
      ActorCode.ACT_05,
      ActorCode.ACT_07,
      ActorCode.ACT_04,
      ActorCode.ACT_03,
      ActorCode.ACT_02,
      ActorCode.ACT_01,
      ActorCode.ACT_13,
    ];
    if (!allowedRoles.includes(session.actorCode)) {
      throw Errors.forbidden('Your role is not authorized to list admissions applications.');
    }

    return await this.workflow.listApplications({ status, pathway, search }, session);
  }

  @Get('applications/:id')
  @RequireActor(
    ActorCode.ACT_05,
    ActorCode.ACT_07,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
    ActorCode.ACT_13,
  )
  async getApplicationDetail(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.workflow.getApplicationDetail(id, session);
  }

  @PublicRoute()
  @Get('applications/:id/status')
  async getApplicationTimeline(
    @Param('id') id: string,
    @CurrentSession() session?: SmisSession,
    @Headers('x-applicant-email') email?: string,
  ) {
    return await this.workflow.trackByApplicationNumber(id, session, email);
  }

  @PublicRoute()
  @Patch('applications/:id/status')
  async patchApplicationByPath(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    assertAdmissionWorkflowActionAllowed(body?.action, session);
    return await this.workflow.updateApplicationWorkflow(id, body, {
      userId: session?.userId,
      actorCode: session?.actorCode,
      email: session?.email,
      ipAddress: req?.ip,
    });
  }

  @Patch('applications')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_13)
  async patchApplicationRoot(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    assertAdmissionWorkflowActionAllowed(body?.action, session);
    const idOrCode = body.applicationId || body.applicationNumber || body.id;
    return await this.workflow.updateApplicationWorkflow(idOrCode, body, {
      userId: session.userId,
      actorCode: session.actorCode,
      email: session.email,
      ipAddress: req?.ip,
    });
  }
}

@Controller('finance')
@UseGuards(SmisAuthzGuard)
export class FinanceWorkflowController {
  constructor(private readonly workflow: EnrollmentWorkflowService) {}

  @Get('applications')
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async listFinanceApplications() {
    return await this.workflow.listFinanceApplications();
  }

  @Post('applications')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async verifyAdmissionApplicationPayment(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.verifyAdmissionPayment(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }

  @Post('applications/verify')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async verifyAdmissionApplicationPaymentAlias(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.verifyAdmissionPayment(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }

  @Post('payments/verify')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async verifyAdmissionPaymentCanonical(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.verifyAdmissionPayment(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }
}

@Controller('registrar')
@UseGuards(SmisAuthzGuard)
export class RegistrarWorkflowController {
  constructor(
    private readonly workflow: EnrollmentWorkflowService,
    @Optional() private readonly academicRecords?: AcademicRecordsService,
    @Optional() private readonly studentCourses?: StudentCourseManagementService,
  ) {}

  /** One student's registered courses and the curriculum courses they can still take (dropdown source). */
  @Get('students/:id/courses')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async listStudentCourses(
    @Param('id') studentId: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('enrollmentId') enrollmentId?: string,
  ) {
    if (!this.studentCourses) throw Errors.internal('Course management unavailable.');
    return { success: true, data: await this.studentCourses.listStudentCourses(studentId, { academicYearId, enrollmentId }) };
  }

  @Post('students/:id/courses')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async addStudentCourse(@Param('id') studentId: string, @Body() body: any, @CurrentSession() session: SmisSession) {
    if (!this.studentCourses) throw Errors.internal('Course management unavailable.');
    const data = await this.studentCourses.addStudentCourse(studentId, body ?? {}, { userId: session.userId, actorCode: session.actorCode });
    return { success: true, data };
  }

  @Delete('students/:id/courses/:registrationId')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async dropStudentCourse(
    @Param('id') studentId: string,
    @Param('registrationId') registrationId: string,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.studentCourses) throw Errors.internal('Course management unavailable.');
    const data = await this.studentCourses.dropStudentCourse(studentId, registrationId, { userId: session.userId, actorCode: session.actorCode });
    return { success: true, data };
  }

  @Get('enrollments')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getEnrollments(
    @Query('q') q?: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('semester') semester?: string,
    @Query('registrationStatus') registrationStatus?: string,
    @Query('pathway') pathway?: string,
    @Query('accountManagementMode') accountManagementMode?: string,
    /** 'desk': applications waiting for registration, lookup lists and student counts, without the students. */
    @Query('view') view?: string,
  ) {
    return await this.workflow.listRegistrarQueue({
      ...(view === 'desk' ? { view } : {}),
      q,
      academicYearId,
      gradeId,
      sectionId,
      semester,
      registrationStatus,
      pathway,
      accountManagementMode,
    });
  }

  @Post('enrollments')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async confirmEnrollment(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.confirmApplicantEnrollment(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }

  @Post('direct-registration')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async directRegistration(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.directRegisterStudent(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }

  // Whole-school roster with contact PII and applicant data: registrar office and leadership only.
  // Teaching staff read their own class rosters through scoped endpoints (BR-017, least privilege).
  @Get('students')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async listStudents(
    @Query('q') q?: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('semester') semester?: string,
    @Query('registrationStatus') registrationStatus?: string,
    @Query('pathway') pathway?: string,
    @Query('accountManagementMode') accountManagementMode?: string,
    /** 'roster': one page of students with their result status; 'catalog': years, grades, sections and curricula only. */
    @Query('view') view?: string,
    @Query('outcome') outcome?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    if (outcome && !['ALL', 'Pass', 'Fail', 'Pending'].includes(outcome)) throw Errors.validation('outcome must be Pass, Fail or Pending.');
    return await this.workflow.listRegistrarQueue({
      ...(view === 'roster' || view === 'catalog' ? { view, outcome, page: Number(page) || 1, pageSize: Number(pageSize) || 25 } : {}),
      q,
      academicYearId,
      gradeId,
      sectionId,
      semester,
      registrationStatus,
      pathway,
      accountManagementMode,
    });
  }

  @Patch('students')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateStudentProfileRoot(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const target = String(body?.studentId || body?.id || body?.studentCode || '').trim();
    return await this.workflow.updateStudentProfile(target, withNormalizedStudentPhone(body), {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Patch('students/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateStudentProfile(
    @Param('id') studentId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.workflow.updateStudentProfile(studentId, withNormalizedStudentPhone(body), {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Post('students/:id/enroll-year')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async enrollStudentAdditionalYear(
    @Param('id') studentId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.workflow.enrollStudentAdditionalYear(studentId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Post('resend-credentials')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async resendActivationInvite(
    @Body() body: { identifier?: string; studentCode?: string; studentId?: string },
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    const identifier = String(body.identifier || body.studentCode || body.studentId || '').trim();
    return await this.workflow.resendStudentActivation(identifier, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
      userAgent: req?.headers['user-agent'],
    });
  }

  @Post('academic-records')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async saveStudentAcademicRecord(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    const saved = await this.academicRecords.saveStudentAcademicRecord(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      enforceApprovalChain: true,
    });
    return { success: true, data: saved };
  }

  /**
   * Previous academic history of a transfer / manually registered student: Grade 8 Ministry results
   * and earlier grades' Semester 1 / Semester 2 report cards with yearly averages and ranks, saved
   * atomically with the issuing school and year.
   */
  @Post('students/:id/previous-records')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async saveStudentPreviousRecords(
    @Param('id') studentId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    const saved = await this.academicRecords.saveStudentPreviousRecords(studentId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
    return { success: true, data: saved };
  }

  /**
   * Records the semester (1 or 2) in which the student joined MAFED. A Semester 2 admission adds the admission
   * grade's Semester 1 to the previous history the Registrar records.
   */
  @Patch('students/:id/admission-semester')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async setAdmissionSemester(
    @Param('id') studentId: string,
    @Body() body: { semester?: number | string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    const data = await this.academicRecords.setAdmissionSemester(studentId, Number(body?.semester), {
      userId: session.userId,
      actorCode: session.actorCode,
    });
    return { success: true, data };
  }

  /** Registrar correction: removes one previous-school or Grade 8 Ministry record entered by mistake. */
  @Delete('students/:id/previous-records/:recordId')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async deleteStudentPreviousRecord(
    @Param('id') studentId: string,
    @Param('recordId') recordId: string,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    const result = await this.academicRecords.deleteStudentPreviousRecord(studentId, recordId, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
    return { success: true, data: result };
  }

  @Get('students/:id/records')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
  )
  async getStudentRecords(
    @Param('id') studentId: string,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    return {
      success: true,
      data: await this.academicRecords.getStudentAcademicHistory(studentId, session),
    };
  }

  @Post('students/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async withdrawStudent(
    @Param('id') studentId: string,
    @Body() body: { withdrawalDate?: string; reason: string; remarks?: string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    return await this.academicRecords.withdrawStudent(studentId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Get('returning/withdrawn')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async searchWithdrawn(@Query('q') q?: string) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    return {
      success: true,
      data: await this.academicRecords.searchWithdrawnAndPreviousStudents(q),
    };
  }

  @Post('returning/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async reactivateWithdrawn(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    return await this.academicRecords.reactivateWithdrawnStudent(body, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  @Get('import/template')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async downloadImportTemplate(@Res() res: Response) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    const buf = await this.academicRecords.generateImportTemplateBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="mafed-students-import-template.xlsx"');
    res.setHeader('Content-Length', String(buf.length));
    return res.status(HttpStatus.OK).send(buf);
  }

  @Post('import/preview')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async previewExcelImport(@Body() body: { fileDataUrl?: string; base64Content?: string }) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    const raw = body.fileDataUrl || body.base64Content || '';
    return {
      success: true,
      data: await this.academicRecords.previewExcelImport(raw),
    };
  }

  @Post('import/commit')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async commitExcelImport(
    @Body() body: { rows: any[] },
    @CurrentSession() session: SmisSession,
  ) {
    if (!this.academicRecords) {
      throw Errors.internal('Academic records service unavailable.');
    }
    return {
      success: true,
      data: await this.academicRecords.commitExcelImport(body.rows, {
        userId: session.userId,
        actorCode: session.actorCode,
      }),
    };
  }
}

@Controller('students')
@UseGuards(SmisAuthzGuard)
export class StudentWorkflowController {
  constructor(
    private readonly workflow: EnrollmentWorkflowService,
    @Optional() private readonly academicResults?: StudentAcademicResultsService,
    @Optional() private readonly studentPortal?: StudentPortalService,
    @Optional() private readonly yearResultsService?: YearResultsService,
  ) {}

  private get yearResults(): YearResultsService {
    if (!this.yearResultsService) throw Errors.internal('Year results service unavailable.');
    return this.yearResultsService;
  }

  private get results(): StudentAcademicResultsService {
    if (!this.academicResults) throw Errors.internal('Student academic results service unavailable.');
    return this.academicResults;
  }

  private get portal(): StudentPortalService {
    if (!this.studentPortal) throw Errors.internal('Student portal service unavailable.');
    return this.studentPortal;
  }

  /** One connected table: registered courses with Registrar-approved S1/S2 marks, yearly averages, ranks. */
  @Get('me/registered-courses')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getMyRegisteredCourses(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
  ) {
    const student = await this.results.resolveStudentEnrollments(session, studentId);
    return { success: true, data: await this.results.getRegisteredCourses(student.id, student) };
  }

  /** Official transcript data: published results only (printed by the Registrar's office). */
  @Get(':id/transcript')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getTranscript(@Param('id') id: string) {
    return { success: true, data: await this.results.getTranscript(id) };
  }

  /**
   * The student's academic-year results as one table: subjects with First Semester, Second Semester and Average,
   * totals, averages and ranks. Only results the Registrar approved and previous-school records appear.
   */
  @Get('me/year-results')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getMyYearResults(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
    @Query('academicYearId') academicYearId?: string,
  ) {
    const id = await this.results.resolveStudentForSession(session, studentId);
    if (academicYearId && !/^[0-9a-f-]{36}$/i.test(academicYearId)) {
      throw Errors.validation('academicYearId must be a UUID.');
    }
    return { success: true, data: await this.yearResults.forStudent(id, academicYearId) };
  }

  /**
   * One semester's published results: Test, Assignment, Final Examination (/60) and Total per course,
   * a summary and one overall semester rank within the grade. `?academicYearId=&semester=1|2`.
   */
  @Get('me/semester-results')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getMySemesterResults(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('semester') semester?: string,
  ) {
    const student = await this.results.resolveStudentEnrollments(session, studentId);
    if (academicYearId && !/^[0-9a-f-]{36}$/i.test(academicYearId)) {
      throw Errors.validation('academicYearId must be a UUID.');
    }
    return { success: true, data: await this.results.getSemesterResults(student.id, { academicYearId, semester }, student) };
  }

  @Get('me/academic-history')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getMyAcademicHistory(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
  ) {
    const student = await this.results.resolveStudentEnrollments(session, studentId);
    return { success: true, data: await this.results.getAcademicHistory(student.id, student) };
  }

  /** The signed-in student's (or verified guardian's) published class timetable. */
  @Get('me/timetable')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12)
  async getMyTimetable(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
  ) {
    return { success: true, data: await this.portal.getMyTimetable(session, studentId) };
  }

  /** Coursework of the signed-in student's (or verified guardian's) class with latest submission. */
  @Get('me/assignments')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12)
  async getMyAssignments(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
  ) {
    return { success: true, data: await this.portal.getMyAssignments(session, studentId) };
  }

  /** Submits a new version of the student's work: `{ documentFileIds: string[], notes?: string }`. */
  @Post('me/assignments/:assignmentId/submissions')
  @RequireActor(ActorCode.ACT_11)
  @HttpCode(HttpStatus.CREATED)
  async submitMyAssignment(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() body: { documentFileIds?: unknown; notes?: unknown },
    @CurrentSession() session: SmisSession,
  ) {
    return { success: true, data: await this.portal.submitMyAssignment(session, assignmentId, body) };
  }

  @Get('me')
  @RequireActor(
    ActorCode.ACT_11,
    ActorCode.ACT_12,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
  )
  async getMyStudentProfile(
    @CurrentSession() session: SmisSession,
    @Query('studentId') studentId?: string,
  ) {
    return await this.workflow.getMyStudentProfile(session, studentId);
  }

  @Get('returning')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_01)
  async getReturning(@Query('q') q?: string, @Query('status') status?: string) {
    return await this.workflow.listReturningCases({ q, status });
  }

  @Post('returning')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async initiateReturning(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.initiateReturningCase(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }

  @Post('returning/:caseId/pay')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_01)
  async payReturning(
    @Param('caseId') caseId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.payReturningCase(caseId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }

  @Post('returning/:caseId/confirm')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async confirmReturning(
    @Param('caseId') caseId: string,
    @CurrentSession() session: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.confirmReturningCase(caseId, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req?.ip,
    });
  }
}
