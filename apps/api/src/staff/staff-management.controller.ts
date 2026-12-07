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
import { StaffProfileService } from './staff-profile.service.js';
import { EmploymentContractService } from './employment-contract.service.js';
import { LeadershipAppointmentService } from './leadership-appointment.service.js';
import { TeacherSubjectAssignmentService } from './teacher-subject-assignment.service.js';

@Controller('staff')
@UseGuards(SmisAuthzGuard)
export class StaffManagementController {
  constructor(
    private readonly profileService: StaffProfileService,
    private readonly contractService: EmploymentContractService,
    private readonly appointmentService: LeadershipAppointmentService,
    private readonly assignmentService: TeacherSubjectAssignmentService,
  ) {}

  /**
   * Create employee profile (MOD-06)
   */
  @Post('employees')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02)
  async createEmployee(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.profileService.createEmployee(body, session.userId);
  }

  /**
   * Retrieve employee profile
   */
  @Get('employees/:id')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02, ActorCode.ACT_03)
  async getEmployee(@Param('id') id: string) {
    return await this.profileService.getEmployee(id);
  }

  /**
   * Update employee profile (MOD-06)
   */
  @Put('employees/:id')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02)
  async updateEmployee(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.profileService.updateEmployee(id, body, session.userId);
  }

  /**
   * Current employee/staff self-dossier (all staff roles)
   */
  @Get('me')
  async getMyProfile(@CurrentSession() session: SmisSession) {
    return await this.profileService.getMyProfile(session.userId, session.personId);
  }

  /**
   * Update own contact coordinates (phone, officeLocation)
   */
  @Put('me/contact')
  async updateMyContact(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.profileService.updateMyContact(
      session.userId,
      session.personId,
      body,
      session.actorCode,
    );
  }

  /**
   * List institutional academic departments
   */
  @Get('departments')
  @RequireActor(
    ActorCode.ACT_06,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
  )
  async listDepartments() {
    return await this.profileService.listDepartments();
  }

  /**
   * List employees
   */
  @Get('employees')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02, ActorCode.ACT_03)
  async listEmployees(
    @Query('departmentId') departmentId?: string,
    @Query('employmentStatus') employmentStatus?: string,
    @Query('search') search?: string,
  ) {
    return await this.profileService.listEmployees({ departmentId, employmentStatus, search });
  }

  /**
   * List confidential employment contracts (TC-055: HR, Director, Admin only)
   */
  @Get('contracts')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async listContracts(
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return await this.contractService.listContracts({ status, search });
  }

  /**
   * Get active contract for a specific employee (TC-055)
   */
  @Get('contracts/active/:employeeId')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async getActiveContract(@Param('employeeId') employeeId: string) {
    return await this.contractService.getActiveContract(employeeId);
  }

  /**
   * Issue employment contract (BR-016)
   */
  @Post('contracts')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02)
  async issueContract(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.contractService.issueContract(body, session.userId);
  }

  /**
   * Terminate contract
   */
  @Post('contracts/:id/terminate')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02)
  async terminateContract(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.contractService.terminateContract(id, session.userId, body.reason);
  }

  /**
   * Create temporal leadership appointment (IC-11, WF-13)
   */
  @Post('appointments')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_03, ActorCode.ACT_02)
  async createAppointment(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.appointmentService.createAppointment(body, session.userId);
  }

  /**
   * Activate appointment (WF-13, BR-021: Exclusive School Director Authority)
   */
  @Post('appointments/:id/activate')
  @RequireActor(ActorCode.ACT_03)
  async activateAppointment(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return await this.appointmentService.activateAppointment(id, session.userId);
  }

  /**
   * End or revoke appointment (WF-13, BR-021: Exclusive School Director Authority)
   */
  @Post('appointments/:id/end')
  @RequireActor(ActorCode.ACT_03)
  async endAppointment(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.appointmentService.endAppointment(id, session.userId, body.reason);
  }

  /**
   * Assign teacher to section & subject (BR-017)
   */
  @Post('teacher-assignments')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02, ActorCode.ACT_03)
  async assignTeacher(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.assignmentService.assignTeacher(body, session.userId);
  }

  /**
   * List teaching assignments for teacher
   */
  @Get('teachers/:id/assignments')
  @RequireActor(ActorCode.ACT_06, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_09, ActorCode.ACT_10)
  async getTeacherAssignments(
    @Param('id') employeeId: string,
    @Query('academicYearId') academicYearId?: string,
  ) {
    return await this.assignmentService.getTeacherAssignments(employeeId, academicYearId);
  }
}
