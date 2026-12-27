import type { RegisterQuery } from '../examinations/result-register.service.js';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Appointment } from '@prisma/client';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  RequireActor,
  RequireAppointment,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { TeacherOpsService } from './teacher-ops.service.js';
import { LeadershipOpsService } from './leadership-ops.service.js';
import type { DisciplinarySeverity, DisciplinaryStatus } from '../governance/disciplinary-case.service.js';

interface AppointmentRequest extends Request {
  activeAppointment?: Appointment;
}

@Controller()
@UseGuards(SmisAuthzGuard)
export class AcademicOperationsController {
  constructor(
    private readonly teacherOps: TeacherOpsService,
    private readonly leadershipOps: LeadershipOpsService,
  ) {}

  // =========================================================================
  // TEACHER PORTAL ENDPOINTS (ACT-08 + Teachers with Active Appointments)
  // =========================================================================

  @Get('teacher/overview')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherOverview(@CurrentSession() session: SmisSession) {
    return this.teacherOps.getOverview(session);
  }

  @Get('teacher/timetable')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherTimetable(@CurrentSession() session: SmisSession) {
    return this.teacherOps.getTimetable(session);
  }

  @Get('teacher/gradebook')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherGradebook(
    @CurrentSession() session: SmisSession,
    @Query('examinationId') examinationId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('subjectId') subjectId?: string,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return this.teacherOps.getGradebookWorkbench(session, { examinationId, sectionId, subjectId, academicYearId });
  }

  @Post('teacher/gradebook/draft')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  saveTeacherDraftMarks(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.teacherOps.saveDraftMarksForTeacher(body, session);
  }

  /** Saves the whole gradebook (every component and student) in one call; a blank cell is "not entered". */
  @Post('teacher/gradebook/draft-all')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  saveAllTeacherDraftMarks(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.teacherOps.saveAllDraftMarksForTeacher(body, session);
  }

  @Post('teacher/gradebook/submit')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  submitTeacherMarks(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.teacherOps.submitMarksForTeacher(body, session);
  }

  @Get('teacher/students')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherStudents(@CurrentSession() session: SmisSession) {
    return this.teacherOps.listStudentsWithPastoral(session);
  }

  @Post('teacher/pastoral-notes')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  createPastoralNote(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.teacherOps.addPastoralNote(body, session);
  }

  @Get('teacher/assignments')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherAssignments(@CurrentSession() session: SmisSession) {
    return this.teacherOps.listAssignments(session);
  }

  @Post('teacher/assignments')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  createTeacherAssignment(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.teacherOps.createAssignment(body, session);
  }

  @Get('teacher/submissions')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherSubmissions(
    @CurrentSession() session: SmisSession,
    @Query('assignmentId') assignmentId?: string,
  ) {
    return this.teacherOps.listSubmissions(session, assignmentId);
  }

  @Post('teacher/submissions/:id/grade')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  gradeSubmission(
    @Param('id') id: string,
    @Body() body: { score?: number | null; comment?: string; action?: 'Graded' | 'ReturnForResubmission'; syncToGradebook?: boolean },
    @CurrentSession() session: SmisSession,
  ) {
    return this.teacherOps.gradeSubmission(id, body, session);
  }

  @Get('teacher/lessons')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherLessons(@CurrentSession() session: SmisSession) {
    return this.teacherOps.listLessonPlans(session);
  }

  @Post('teacher/lessons')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  createTeacherLesson(@Body() body: any, @CurrentSession() session: SmisSession) {
    return this.teacherOps.createLessonPlan(body, session);
  }

  @Post('teacher/lessons/:id/submit')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  submitTeacherLesson(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.teacherOps.submitLessonPlan(id, session);
  }

  @Get('teacher/profile')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeacherProfile(@CurrentSession() session: SmisSession) {
    return this.teacherOps.getProfile(session);
  }

  @Put('teacher/profile')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  updateTeacherProfile(
    @Body() body: { phone?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.teacherOps.updateContact(body, session);
  }

  // =========================================================================
  // INTEGRATED DEPARTMENT HEAD ENDPOINTS (ACT-09 + IC-11 Active Appointment)
  // =========================================================================

  @Get('depthead/overview')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptOverview(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getDeptHeadOverview(session, req.activeAppointment);
  }

  @Get('depthead/moderation')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptModeration(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listDeptModerationSubmissions(session, req.activeAppointment);
  }

  @Post('depthead/moderation')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  reviewDeptModeration(
    @Body() body: { markSubmissionId: string; decision: 'Approved' | 'Returned'; comments?: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.reviewDeptModeration(body, session, req.activeAppointment);
  }

  @Get('depthead/lesson-reviews')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptLessonReviews(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listDeptLessonPlans(session, req.activeAppointment);
  }

  @Post('depthead/lesson-reviews')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  postDeptLessonReview(
    @Body() body: { lessonPlanId: string; decision: 'Approved' | 'RevisionRequested'; reviewComment?: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.reviewDeptLessonPlan(body, session, req.activeAppointment);
  }

  @Get('depthead/faculty')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptFaculty(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listDeptFaculty(session, req.activeAppointment);
  }

  @Get('depthead/assignment-options')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptAssignmentOptions(
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
    @Query('academicYearId') academicYearId?: string,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.leadershipOps.getDeptAssignmentOptions(
      session,
      req.activeAppointment,
      academicYearId,
      departmentId,
    );
  }

  @Post('depthead/assignments')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  assignDeptTeacher(
    @Body()
    body: {
      academicYearId?: string;
      departmentId?: string;
      gradeId?: string;
      streamId?: string | null;
      sectionId: string;
      subjectId: string;
      employeeId: string;
      assignmentRole?: 'Primary' | 'CoTeacher';
    },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.assignDeptTeacher(body, session, req.activeAppointment);
  }

  @Patch('depthead/assignments/:id')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  reassignDeptTeacher(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: {
      employeeId?: string;
      assignmentRole?: 'Primary' | 'CoTeacher';
      academicYearId?: string;
      gradeId?: string;
      streamId?: string | null;
      sectionId?: string;
      subjectId?: string;
      departmentId?: string;
      isActive?: boolean;
    },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.reassignDeptTeacher(id, body, session, req.activeAppointment);
  }

  @Post('depthead/assignments/:id/deactivate')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  deactivateDeptAssignment(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.deactivateDeptAssignment(id, session, req.activeAppointment);
  }

  @Get('depthead/timetables')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptTimetables(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listDeptTimetables(session, req.activeAppointment);
  }

  @Get('depthead/curriculum')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptCurriculum(
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('streamId') streamId?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.leadershipOps.listDeptCurriculum(session, req.activeAppointment, {
      academicYearId,
      gradeId,
      streamId,
      includeInactive: includeInactive === 'true',
    });
  }

  @Post('depthead/curriculum')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  addDeptCurriculum(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.addDeptCurriculumItem(body, session, req.activeAppointment);
  }

  @Patch('depthead/curriculum/:id')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  updateDeptCurriculum(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.updateDeptCurriculumItem(id, body ?? {}, session, req.activeAppointment);
  }

  @Get('depthead/analytics')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptAnalytics(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getDeptAnalytics(session, req.activeAppointment);
  }

  @Get('depthead/discrepancies')
  @RequireActor(ActorCode.ACT_09)
  @RequireAppointment('DepartmentHead')
  getDeptDiscrepancies(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getDeptDiscrepancies(session, req.activeAppointment);
  }

  // =========================================================================
  // INTEGRATED HEAD OF GRADE ENDPOINTS (ACT-10 + IC-11 Active Appointment)
  // =========================================================================

  @Get('gradehead/overview')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeOverview(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getGradeHeadOverview(session, req.activeAppointment);
  }

  @Get('gradehead/cases')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeCases(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listGradeCases(session, req.activeAppointment);
  }

  @Post('gradehead/cases')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  createGradeCase(
    @Body() body: { studentId: string; academicYearId?: string; severity: DisciplinarySeverity; summary: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.createGradeCase(body, session, req.activeAppointment);
  }

  @Post('gradehead/cases/:id/transition')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  transitionGradeCase(
    @Param('id') id: string,
    @Body() body: { newStatus: DisciplinaryStatus; notes?: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.transitionGradeCase(id, body, session, req.activeAppointment);
  }

  @Get('gradehead/academics')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeAcademics(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getGradeAcademics(session, req.activeAppointment);
  }

  @Get('gradehead/academics/submissions/:id/lines')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeSubmissionLines(@Param('id') id: string, @CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getGradeSubmissionLines(session, id, req.activeAppointment);
  }

  /** Provisional semester ranking of the grade (Department Head-approved sheets) for the Head of Grade to review. */
  @Get('gradehead/rank-preview')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeRankPreview(
    @Query('examinationId') examinationId: string,
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.getGradeRankPreview(String(examinationId ?? ''), session, req.activeAppointment);
  }

  /** Academic-year results table (First Semester, Second Semester, Average, totals, ranks) of a section of the grade. */
  @Get('gradehead/year-results')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeYearResults(
    @Query('academicYearId') academicYearId: string | undefined,
    @Query('gradeId') gradeId: string | undefined,
    @Query('sectionId') sectionId: string | undefined,
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.getGradeYearResults(session, { academicYearId, gradeId, sectionId }, req.activeAppointment);
  }

  /** The Head of Grade's result registers: assigned grade only, every academic year. */
  @Get('gradehead/registers')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeRegister(@Query() query: RegisterQuery, @CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getGradeRegister(session, query, req.activeAppointment);
  }

  /** The result register of the sections and subjects the teacher teaches (Department Head: the department's subjects). */
  @Get('teacher/registers')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeachingRegister(@Query() query: RegisterQuery, @CurrentSession() session: SmisSession) {
    return this.leadershipOps.getTeachingRegister(session, query);
  }

  /** Year results of the sections and subjects the teacher teaches (Department Head: the department's subjects). */
  @Get('teacher/year-results')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTeachingYearResults(
    @Query('academicYearId') academicYearId: string | undefined,
    @Query('sectionId') sectionId: string | undefined,
    @CurrentSession() session: SmisSession,
  ) {
    return this.leadershipOps.getTeachingYearResults(session, { academicYearId, sectionId });
  }

  /** Academic years and examinations (with semester) of the Head of Grade's grade, for the consolidated view. */
  @Get('gradehead/consolidated/examinations')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  listGradeConsolidatedExaminations(
    @Query('academicYearId') academicYearId: string | undefined,
    @Query('gradeId') gradeId: string | undefined,
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.listGradeConsolidatedExaminations(session, academicYearId, req.activeAppointment, gradeId || undefined);
  }

  /** Consolidated class results: students × registered courses, approval status, totals, semester rank. */
  @Get('gradehead/consolidated')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeConsolidatedResults(
    @Query('examinationId') examinationId: string,
    @Query('sectionId') sectionId: string | undefined,
    @Query('gradeId') gradeId: string | undefined,
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.getGradeConsolidatedResults(session, { examinationId, sectionId, gradeId: gradeId || undefined }, req.activeAppointment);
  }

  /** Approves a complete section's results and forwards every course of it to the Registrar together. */
  @Post('gradehead/consolidated/forward')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  forwardGradeSectionResults(
    @Body() body: { examinationId: string; sectionId: string; comments?: string; gradeId?: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.forwardGradeSectionResults(session, body, req.activeAppointment);
  }

  @Post('gradehead/moderation')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  reviewGradeModeration(
    @Body() body: { markSubmissionId: string; decision: 'Approved' | 'Returned'; comments?: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.reviewGradeMarkSubmission(body, session, req.activeAppointment);
  }

  @Get('gradehead/probation')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeProbation(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listProbationCases(session, req.activeAppointment);
  }

  @Post('gradehead/probation')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  createGradeProbation(
    @Body() body: { studentEnrollmentId: string; triggerReason: string; interventionPlan: string; averageScore?: number },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.createProbationCase(body, session, req.activeAppointment);
  }

  @Patch('gradehead/probation/:id')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  updateGradeProbation(
    @Param('id') id: string,
    @Body() body: { status: 'Active' | 'Monitoring' | 'Cleared' | 'Escalated'; interventionPlan?: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.updateProbationStatus(id, body, session, req.activeAppointment);
  }

  @Get('gradehead/attendance')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeAttendance(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.getGradeAttendanceOverview(session, req.activeAppointment);
  }

  @Get('gradehead/sections')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeSections(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listGradeSections(session, req.activeAppointment);
  }

  @Post('gradehead/sections/balance')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  balanceGradeSection(
    @Body() body: { studentEnrollmentId: string; targetSectionId: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.reassignStudentSection(body, session, req.activeAppointment);
  }

  @Get('gradehead/houses')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeHouses(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listHouses(session, req.activeAppointment);
  }

  @Post('gradehead/houses')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  createGradeHouseRecord(
    @Body() body: { houseName: string; category?: string; points: number; prefectTitle?: string; reason: string; sectionId?: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.createHouseRecord(body, session, req.activeAppointment);
  }

  @Get('gradehead/conferences')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  getGradeConferences(@CurrentSession() session: SmisSession, @Req() req: AppointmentRequest) {
    return this.leadershipOps.listConferences(session, req.activeAppointment);
  }

  @Post('gradehead/conferences')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  scheduleGradeConference(
    @Body() body: { studentId: string; proposedSlot: string },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.scheduleConference(body, session, req.activeAppointment);
  }

  @Patch('gradehead/conferences/:id')
  @RequireActor(ActorCode.ACT_10)
  @RequireAppointment('HeadOfGrade')
  updateGradeConference(
    @Param('id') id: string,
    @Body() body: { status: 'Accepted' | 'Declined' | 'Completed' },
    @CurrentSession() session: SmisSession,
    @Req() req: AppointmentRequest,
  ) {
    return this.leadershipOps.updateConferenceStatus(id, body, session, req.activeAppointment);
  }
}
