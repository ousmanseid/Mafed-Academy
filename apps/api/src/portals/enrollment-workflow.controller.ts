import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ActorCode, Errors } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { EnrollmentWorkflowService } from './enrollment-workflow.service.js';

@Controller('admissions')
@UseGuards(SmisAuthzGuard)
export class AdmissionsWorkflowController {
  constructor(private readonly workflow: EnrollmentWorkflowService) {}

  @PublicRoute()
  @Get('applications')
  async getOrTrackApplications(
    @Query('search') search?: string,
    @Query('applicationNumber') applicationNumber?: string,
    @Query('status') status?: string,
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    const exactSearch = (applicationNumber || search || '').trim();
    if (exactSearch && !session) {
      return this.workflow.trackByApplicationNumber(exactSearch);
    }

    if (session && [ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02, ActorCode.ACT_07].includes(session.actorCode)) {
      return this.workflow.listApplications({ status, search: exactSearch || undefined });
    }

    if (exactSearch) {
      return this.workflow.trackByApplicationNumber(exactSearch);
    }

    // Require authentication to list all applications (never leak full applicant roster publicly)
    const hasCookie = Boolean(req?.signedCookies?.mafed_session || req?.cookies?.mafed_session);
    if (!hasCookie && !session) {
      throw Errors.unauthorized('Authentication required or provide an exact Application ID (?search=ADM-...).');
    }
    throw Errors.forbidden('Insufficient role permissions to browse applicant roster.');
  }

  @PublicRoute()
  @Get('applications/:id/status')
  async getApplicationTimeline(@Param('id') id: string) {
    return this.workflow.trackByApplicationNumber(decodeURIComponent(id));
  }

  @PublicRoute()
  @Patch('applications/:id/status')
  async patchApplicationByPath(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session?: SmisSession,
    @Req() req?: Request,
  ) {
    const action = String(body?.action || '').toUpperCase();
    if (action !== 'RESUBMIT' && !session) {
      throw Errors.unauthorized('Authentication required for admissions office review decisions.');
    }
    return this.workflow.updateApplicationWorkflow(decodeURIComponent(id), body, {
      userId: session?.userId,
      actorCode: session?.actorCode,
      ipAddress: req?.ip,
    });
  }

  @Patch('applications')
  @RequireActor(ActorCode.ACT_05, ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async patchApplicationRoot(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    const id = body?.applicationNumber || body?.applicationId || body?.id;
    if (!id) throw Errors.validation('applicationNumber or applicationId is required.');
    return this.workflow.updateApplicationWorkflow(String(id), body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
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
    return this.workflow.listFinanceApplications();
  }

  @Post('applications')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03)
  async verifyAdmissionApplicationPayment(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.verifyAdmissionPayment(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Post('applications/verify')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03)
  async verifyAdmissionApplicationPaymentAlias(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.verifyAdmissionPayment(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }
}

@Controller('registrar')
@UseGuards(SmisAuthzGuard)
export class RegistrarWorkflowController {
  constructor(private readonly workflow: EnrollmentWorkflowService) {}

  @Get('enrollments')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async getEnrollments() {
    return this.workflow.listRegistrarQueue();
  }

  @Post('enrollments')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async confirmEnrollment(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.confirmApplicantEnrollment(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Post('direct-registration')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async directRegistration(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.directRegisterStudent(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Get('students')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
  )
  async listStudents() {
    const queue = await this.workflow.listRegistrarQueue();
    return { success: true, total: queue.students.length, data: queue.students };
  }

  @Post('resend-credentials')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async resendActivationInvite(
    @Body() body: { identifier: string },
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.resendStudentActivation(String(body?.identifier || ''), {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}

@Controller('students')
@UseGuards(SmisAuthzGuard)
export class StudentWorkflowController {
  constructor(private readonly workflow: EnrollmentWorkflowService) {}

  @Get('me')
  @RequireActor(
    ActorCode.ACT_11,
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
  )
  async getMyStudentProfile(
    @CurrentSession() session: SmisSession,
    @Query('identifier') identifier?: string,
  ) {
    return this.workflow.getMyStudentProfile(session, identifier);
  }

  @Get('returning')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_07, ActorCode.ACT_03, ActorCode.ACT_02)
  async getReturning(@Query('q') q?: string, @Query('status') status?: string) {
    return this.workflow.listReturningCases({ q, status });
  }

  @Post('returning')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async initiateReturning(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.initiateReturningCase(body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Post('returning/:caseId/pay')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_07, ActorCode.ACT_03)
  async payReturning(
    @Param('caseId') caseId: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.payReturningCase(caseId, body, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }

  @Post('returning/:caseId/confirm')
  @HttpCode(HttpStatus.OK)
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_03, ActorCode.ACT_02)
  async confirmReturning(
    @Param('caseId') caseId: string,
    @CurrentSession() session: SmisSession,
    @Req() req: Request,
  ) {
    return this.workflow.confirmReturningCase(caseId, {
      userId: session.userId,
      actorCode: session.actorCode,
      ipAddress: req.ip,
    });
  }
}
