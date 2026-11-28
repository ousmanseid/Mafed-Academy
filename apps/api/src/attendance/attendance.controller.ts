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
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { DailyAttendanceService, type RecordDailyAttendanceDto } from './daily-attendance.service.js';
import { PeriodAttendanceService, type RecordPeriodAttendanceDto } from './period-attendance.service.js';
import { AttendanceAbsenceThresholdService } from './attendance-absence-threshold.service.js';
import {
  AttendanceCorrectionService,
  type CorrectAttendanceDto,
  type SubmitAbsenceExplanationDto,
  type ReviewAbsenceExplanationDto,
} from './attendance-correction.service.js';

@Controller('attendance')
@UseGuards(SmisAuthzGuard)
export class AttendanceController {
  constructor(
    private readonly dailyAttendanceService: DailyAttendanceService,
    private readonly periodAttendanceService: PeriodAttendanceService,
    private readonly thresholdService: AttendanceAbsenceThresholdService,
    private readonly correctionService: AttendanceCorrectionService,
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
  ) {
    return await this.dailyAttendanceService.getDailyAttendance(sectionId, date);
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
  ) {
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
   * Evaluate absence rates and consecutive absences for a student (BR-008, TC-026..TC-029)
   */
  @Get('thresholds/student/:enrollmentId')
  @RequireActor(
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_01,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
  )
  async evaluateStudentAbsences(
    @Param('enrollmentId') enrollmentId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('subjectId') subjectId?: string,
    @CurrentSession() session?: SmisSession,
  ) {
    return await this.thresholdService.evaluateStudentAbsences(
      enrollmentId,
      {
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined,
        subjectId,
      },
      session?.userId,
    );
  }

  /**
   * Scan section for students exceeding absence thresholds (15% warning, 20% critical)
   */
  @Get('thresholds/section/:sectionId')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_10, ActorCode.ACT_04, ActorCode.ACT_03)
  async scanSectionAbsenceThresholds(
    @Param('sectionId') sectionId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.thresholdService.scanSectionAbsenceThresholds(sectionId, session.userId);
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
  async getRecordCorrections(@Param('recordId') recordId: string) {
    return await this.correctionService.getRecordCorrections(recordId);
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
