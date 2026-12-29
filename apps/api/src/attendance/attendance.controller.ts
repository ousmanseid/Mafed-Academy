import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { assertEnrollmentAccess } from '../auth/enrollment-access.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  assertTeacherSectionScope,
  isAssignmentScopedActor,
  resolveOwnEmployeeId,
} from '../auth/teacher-assignment-scope.js';
import { DailyAttendanceService, type RecordDailyAttendanceDto } from './daily-attendance.service.js';
import { PeriodAttendanceService, type RecordPeriodAttendanceDto } from './period-attendance.service.js';
import { AttendanceAbsenceThresholdService } from './attendance-absence-threshold.service.js';
import {
  AttendanceCorrectionService,
  type CorrectAttendanceDto,
  type SubmitAbsenceExplanationDto,
  type ReviewAbsenceExplanationDto,
} from './attendance-correction.service.js';
import { eager } from '../academic-ops/eager.js';

/** Staff who read any student's absence thresholds (unchanged); students/parents are ownership-checked. */
const THRESHOLD_READ_STAFF = [
  ActorCode.ACT_08,
  ActorCode.ACT_09,
  ActorCode.ACT_10,
  ActorCode.ACT_04,
  ActorCode.ACT_03,
  ActorCode.ACT_01,
] as const;

@Controller('attendance')
@UseGuards(SmisAuthzGuard)
export class AttendanceController {
  constructor(
    private readonly dailyAttendanceService: DailyAttendanceService,
    private readonly periodAttendanceService: PeriodAttendanceService,
    private readonly thresholdService: AttendanceAbsenceThresholdService,
    private readonly correctionService: AttendanceCorrectionService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Record batch daily homeroom attendance (WF-06, TC-024)
   */
  @Post('daily')
  @RequireActor(
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_01,
  )
  async recordDailyAttendance(
    @Body() dto: RecordDailyAttendanceDto,
    @CurrentSession() session: SmisSession,
  ) {
    await assertTeacherSectionScope(this.prisma, session, { sectionId: dto?.sectionId });
    return await this.dailyAttendanceService.recordDailyAttendance(dto, session.userId);
  }

  /**
   * Retrieve daily homeroom attendance for a section and date
   */
  @Get('daily')
  @RequireActor(
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_01,
  )
  async getDailyAttendance(
    @Query('sectionId') sectionId: string,
    @Query('date') date: string,
    @CurrentSession() session?: SmisSession,
  ) {
    // Read alongside the scope check and returned only when it passes.
    const records$ = eager(() => this.dailyAttendanceService.getDailyAttendance(sectionId, date));
    await assertTeacherSectionScope(this.prisma, session, { sectionId });
    return await records$;
  }

  /**
   * Record subject period-level attendance (MOD-07, BR-008, BR-017, TC-025)
   */
  @Post('period')
  @RequireActor(
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
  )
  async recordPeriodAttendance(
    @Body() dto: RecordPeriodAttendanceDto,
    @CurrentSession() session: SmisSession,
  ) {
    if (isAssignmentScopedActor(session)) {
      // A teacher records only as themself: never trust a client-supplied employeeId (BR-017).
      const ownEmployeeId = await resolveOwnEmployeeId(this.prisma, session);
      if (dto?.employeeId && dto.employeeId !== ownEmployeeId) {
        throw Errors.forbidden(
          'Teachers may record attendance only under their own employee record (BR-017).',
          'ATTENDANCE_EMPLOYEE_MISMATCH',
        );
      }
      dto = { ...dto, employeeId: ownEmployeeId };
    }
    return await this.periodAttendanceService.recordPeriodAttendance(dto, session.userId);
  }

  /**
   * Retrieve subject period-level attendance for a section, period, and date
   */
  @Get('period')
  @RequireActor(
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
  )
  async getPeriodAttendance(
    @Query('sectionId') sectionId: string,
    @Query('date') date: string,
    @Query('periodNo') periodNo: string,
    @Query('subjectId') subjectId: string,
    @CurrentSession() session?: SmisSession,
  ) {
    await assertTeacherSectionScope(this.prisma, session, { sectionId, subjectId });
    return await this.periodAttendanceService.getPeriodAttendance(
      sectionId,
      subjectId,
      parseInt(periodNo, 10),
      date,
    );
  }

  /**
   * Active teaching assignments for the authenticated teacher (BR-017).
   */
  @Get('period/assignments')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  async getMyTeachingAssignments(@CurrentSession() session: SmisSession) {
    return await this.periodAttendanceService.getMyAssignments(session.personId);
  }

  /**
   * Real section roster, scoped to the teacher's active assignment (BR-017).
   */
  @Get('period/roster')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  async getAssignedSectionRoster(
    @Query('academicYearId') academicYearId: string,
    @Query('sectionId') sectionId: string,
    @Query('subjectId') subjectId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.periodAttendanceService.getAssignedSectionRoster(
      session.personId,
      academicYearId,
      sectionId,
      subjectId,
    );
  }

  /**
   * Evaluate absence rates and consecutive absences for a student (BR-008, TC-026..TC-029).
   * Read-only: never records alerts or notifies anyone. Students and parents only for their own /
   * their verified linked child's enrollment.
   */
  @Get('thresholds/student/:enrollmentId')
  @RequireActor(...THRESHOLD_READ_STAFF, ActorCode.ACT_11, ActorCode.ACT_12)
  async evaluateStudentAbsences(
    @Param('enrollmentId') enrollmentId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('subjectId') subjectId?: string,
    @CurrentSession() session?: SmisSession,
  ) {
    await assertEnrollmentAccess(this.prisma, enrollmentId, session, {
      staffActors: THRESHOLD_READ_STAFF,
      resourceLabel: 'attendance records',
    });
    return await this.thresholdService.evaluateStudentAbsences(enrollmentId, {
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
      subjectId,
    });
  }

  /**
   * Scan section for students exceeding absence thresholds (15% warning, 20% critical). Read-only.
   */
  @Get('thresholds/section/:sectionId')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03)
  async scanSectionAbsenceThresholds(@Param('sectionId') sectionId: string, @CurrentSession() session?: SmisSession) {
    await assertTeacherSectionScope(this.prisma, session, { sectionId });
    return await this.thresholdService.scanSectionAbsenceThresholds(sectionId);
  }

  /**
   * Explicit alert workflow (BR-008, EV-11): record an absence alert for one student and notify the
   * verified guardians, at most once per threshold per school day. Staff only.
   */
  @Post('thresholds/student/:enrollmentId/alerts')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03)
  async generateStudentAbsenceAlerts(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentSession() session: SmisSession,
  ) {
    if (isAssignmentScopedActor(session)) {
      const enrollment = await this.prisma.studentEnrollment.findUnique({ where: { id: enrollmentId }, select: { sectionId: true } });
      if (!enrollment?.sectionId) throw Errors.notFound('Enrollment not found.');
      await assertTeacherSectionScope(this.prisma, session, { sectionId: enrollment.sectionId });
    }
    return await this.thresholdService.generateStudentAbsenceAlerts(enrollmentId, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  /**
   * Explicit alert workflow for every flagged student of a section (same once-per-day rule). Staff only.
   */
  @Post('thresholds/section/:sectionId/alerts')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03)
  async generateSectionAbsenceAlerts(
    @Param('sectionId') sectionId: string,
    @CurrentSession() session: SmisSession,
  ) {
    await assertTeacherSectionScope(this.prisma, session, { sectionId });
    return await this.thresholdService.generateSectionAbsenceAlerts(sectionId, {
      userId: session.userId,
      actorCode: session.actorCode,
    });
  }

  /**
   * Submit audited attendance status correction with mandatory reason (TC-030)
   */
  @Post('corrections')
  @RequireActor(ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_01)
  async correctAttendanceStatus(
    @Body() dto: CorrectAttendanceDto,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.correctionService.correctAttendanceStatus(dto, session.userId);
  }

  /**
   * Retrieve correction and absence explanation audit history for an attendance record (TC-030)
   */
  @Get('corrections/:recordId')
  @RequireActor(
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_01,
  )
  async getRecordCorrections(
    @Param('recordId') recordId: string,
    @CurrentSession() session?: SmisSession,
  ) {
    // Read alongside the scope check and returned only when it passes.
    const corrections$ = eager(() => this.correctionService.getRecordCorrections(recordId));
    if (isAssignmentScopedActor(session)) {
      const record = await this.prisma.attendanceRecord.findUnique({
        where: { id: recordId },
        select: { sectionId: true },
      });
      if (!record) throw Errors.notFound(`Attendance record ${recordId} not found.`);
      await assertTeacherSectionScope(this.prisma, session, { sectionId: record.sectionId });
    }
    return await corrections$;
  }

  /**
   * Submit absence explanation by student or parent (UC-22, FR-011)
   */
  @Post('explanations')
  @RequireActor(ActorCode.ACT_11, ActorCode.ACT_12, ActorCode.ACT_04)
  async submitAbsenceExplanation(
    @Body() dto: SubmitAbsenceExplanationDto,
    @CurrentSession() session: SmisSession,
  ) {
    // A student may explain only their own absences; a parent only those of a verified linked child.
    if (session.actorCode === ActorCode.ACT_11 || session.actorCode === ActorCode.ACT_12) {
      const owned = await this.prisma.attendanceRecord.findFirst({
        where: {
          id: String(dto?.attendanceRecordId || ''),
          studentEnrollment: {
            student:
              session.actorCode === ActorCode.ACT_11
                ? { person: { userAccount: { id: session.userId } } }
                : {
                    parentStudentLinks: {
                      some: {
                        verificationStatus: 'Verified',
                        isActive: true,
                        guardian: { person: { userAccount: { id: session.userId } } },
                      },
                    },
                  },
          },
        },
        select: { id: true },
      });
      if (!owned) throw Errors.notFound(`Attendance record ${dto?.attendanceRecordId} not found.`);
    }
    return await this.correctionService.submitAbsenceExplanation(dto, session.userId);
  }

  /**
   * Review and decide on absence explanation (FR-011)
   */
  @Put('explanations/:id/review')
  @RequireActor(ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03)
  async reviewAbsenceExplanation(
    @Param('id') id: string,
    @Body() body: { status: 'Approved' | 'Rejected'; reviewReason?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.correctionService.reviewAbsenceExplanation(
      {
        explanationId: id,
        status: body.status,
        reviewReason: body.reviewReason,
      },
      session.userId,
    );
  }
}
