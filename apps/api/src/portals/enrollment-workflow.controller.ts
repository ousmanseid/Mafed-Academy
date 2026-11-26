import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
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
  ) {
    const queryCode = (code || trackingCode || '').trim();
    if (queryCode) {
      return await this.workflow.trackByApplicationNumber(queryCode, session);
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
      ActorCode.ACT_16,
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
    ActorCode.ACT_16,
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
  ) {
    return await this.workflow.trackByApplicationNumber(id, session);
  }

  @PublicRoute()
  @Patch('applications/:id/status')
  async patchApplicationByPath(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    return await this.workflow.updateApplicationWorkflow(id, body, {
      userId: session?.userId,
      actorCode: session?.actorCode,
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
    const idOrCode = body.applicationId || body.applicationNumber || body.id;
    return await this.workflow.updateApplicationWorkflow(idOrCode, body, {
      userId: session.userId,
      actorCode: session.actorCode,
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
  ) {}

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
  ) {
    return await this.workflow.listRegistrarQueue({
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

  @Get('students')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
  )
  async listStudents(
    @Query('q') q?: string,
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('semester') semester?: string,
    @Query('registrationStatus') registrationStatus?: string,
    @Query('pathway') pathway?: string,
    @Query('accountManagementMode') accountManagementMode?: string,
  ) {
    return await this.workflow.listRegistrarQueue({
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
    return await this.workflow.updateStudentProfile(target, body, {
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
    return await this.workflow.updateStudentProfile(studentId, body, {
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
    });
    return { success: true, data: saved };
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
  constructor(private readonly workflow: EnrollmentWorkflowService) {}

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
