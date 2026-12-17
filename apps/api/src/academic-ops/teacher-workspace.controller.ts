import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { CurrentSession } from '../auth/decorators/auth.decorators.js';
import { RequireActor } from '../auth/decorators/auth.decorators.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import type { SmisSession } from '../auth/session.service.js';
import type { MafedAttendanceStatus } from '../attendance/daily-attendance.service.js';
import { TeacherMaterialsService } from './teacher-materials.service.js';

/**
 * Every handler here reads the authenticated session and declares @RequireActor, so the controller
 * must run the SMIS authorization guard like every other non-public controller (there is no global guard).
 */
@Controller('teacher')
@UseGuards(SmisAuthzGuard)
export class TeacherWorkspaceController {
  constructor(private readonly materialsService: TeacherMaterialsService) {}

  @Get('materials')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  listMaterials(@CurrentSession() session: SmisSession) {
    return this.materialsService.listMaterials(session);
  }

  @Post('materials')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  uploadMaterial(
    @Body()
    body: {
      teacherAssignmentId: string;
      title: string;
      description?: string;
      originalFilename: string;
      mimeType: string;
      contentBase64: string;
    },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.uploadMaterial(body, session);
  }

  @Patch('materials/:id')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  updateMaterial(
    @Param('id') id: string,
    @Body()
    body: {
      title?: string;
      description?: string;
      teacherAssignmentId?: string;
      originalFilename?: string;
      mimeType?: string;
      contentBase64?: string;
    },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.updateMaterial(id, body, session);
  }

  @Post('assignments/:id/attachment')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  attachAssignmentMaterial(
    @Param('id') assignmentId: string,
    @Body()
    body: {
      title?: string;
      originalFilename: string;
      mimeType: string;
      contentBase64: string;
    },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.attachSupportingFileToAssignment(assignmentId, body, session);
  }

  @Patch('assignments/:id/status')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  updateAssignmentStatus(
    @Param('id') assignmentId: string,
    @Body() body: { status: 'Draft' | 'Published' | 'Closed' },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.updateAssignmentStatus(assignmentId, body.status, session);
  }

  @Get('assignments/details')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  listEnrichedAssignments(@CurrentSession() session: SmisSession) {
    return this.materialsService.listEnrichedAssignments(session);
  }

  @Get('submissions/details')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  listEnrichedSubmissions(
    @Query('assignmentId') assignmentId: string | undefined,
    @Query('includeMissing') includeMissing: string | undefined,
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.listEnrichedSubmissions(session, assignmentId, includeMissing === 'true');
  }

  @Get('attendance/records')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getAttendanceRecords(
    @Query('sectionId') sectionId: string,
    @Query('subjectId') subjectId: string | undefined,
    @Query('date') date: string | undefined,
    @Query('periodNo') periodNo: string | undefined,
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.getTeacherAttendanceRecords(
      {
        sectionId,
        subjectId,
        date,
        periodNo: periodNo ? Number(periodNo) : undefined,
      },
      session,
    );
  }

  @Get('attendance/explanations')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  listAbsenceExplanations(@CurrentSession() session: SmisSession) {
    return this.materialsService.listTeacherAbsenceExplanations(session);
  }

  @Post('attendance/corrections')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  correctTeacherAttendance(
    @Body()
    body: {
      attendanceRecordId: string;
      correctedStatus: MafedAttendanceStatus;
      reason: string;
    },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.correctTeacherAttendance(body, session);
  }

  @Put('attendance/explanations/:id/review')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  reviewAbsenceExplanation(
    @Param('id') id: string,
    @Body() body: { status: 'Approved' | 'Rejected'; reviewReason?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.reviewTeacherAbsenceExplanation(id, body, session);
  }

  @Get('timetable/details')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getTimetableWithConflicts(@CurrentSession() session: SmisSession) {
    return this.materialsService.getTimetableWithConflicts(session);
  }

  @Get('gradebook/details')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getGradebookDetails(
    @Query('examinationId') examinationId: string | undefined,
    @Query('sectionId') sectionId: string | undefined,
    @Query('subjectId') subjectId: string | undefined,
    @Query('academicYearId') academicYearId: string | undefined,
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.getGradebookDetails(
      { examinationId, sectionId, subjectId, academicYearId },
      session,
    );
  }

  @Post('gradebook/draft-safe')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  saveDraftMarksSafe(
    @Body()
    body: {
      examinationId: string;
      sectionId: string;
      subjectId: string;
      assessmentComponentId: string;
      scores: { studentEnrollmentId: string; rawScore: number }[];
    },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.saveDraftMarksSafe(body, session);
  }

  @Post('gradebook/correction-request')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  requestCorrection(
    @Body()
    body: {
      resultPublicationId: string;
      studentEnrollmentId: string;
      subjectId: string;
      proposedScore: number;
      reason: string;
    },
    @CurrentSession() session: SmisSession,
  ) {
    return this.materialsService.requestPostPublicationCorrection(body, session);
  }

  @Get('profile/details')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getProfileDetails(@CurrentSession() session: SmisSession) {
    return this.materialsService.getProfileDetails(session);
  }

  @Get('dashboard-metrics')
  @RequireActor(ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10)
  getDashboardOverview(@CurrentSession() session: SmisSession) {
    return this.materialsService.getDashboardOverview(session);
  }
}
