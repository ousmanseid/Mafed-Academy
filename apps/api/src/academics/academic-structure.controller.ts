import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { AcademicYearService } from './academic-year.service.js';
import { CurriculumService } from './curriculum.service.js';
import { ClassroomService } from './classroom.service.js';
import { TimetableService } from './timetable.service.js';

@Controller('academics')
@UseGuards(SmisAuthzGuard)
export class AcademicStructureController {
  constructor(
    private readonly yearService: AcademicYearService,
    private readonly curriculumService: CurriculumService,
    private readonly classroomService: ClassroomService,
    private readonly timetableService: TimetableService,
  ) {}

  /**
   * Create academic year (MOD-04, BR-015)
   */
  @Post('years')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async createYear(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.yearService.createAcademicYear(body, session.userId);
  }

  /**
   * Get current active academic year
   */
  @Get('years/current')
  @PublicRoute()
  async getCurrentYear() {
    return await this.yearService.getCurrentAcademicYear();
  }

  /**
   * Set academic year as active current year (BR-015, TC-020)
   */
  @Post('years/:id/set-current')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async setCurrentYear(
    @Param('id') yearId: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.yearService.setCurrentAcademicYear(yearId, session.userId);
  }

  /**
   * Create term/semester within academic year
   */
  @Post('terms')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async createTerm(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.yearService.createTerm(body, session.userId);
  }

  /**
   * Create department
   */
  @Post('departments')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async createDepartment(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.curriculumService.createDepartment(body, session.userId);
  }

  /**
   * Create master subject
   */
  @Post('subjects')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_09)
  async createSubject(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.curriculumService.createSubject(body, session.userId);
  }

  /**
   * Map subject into curriculum (BR-004)
   */
  @Post('curriculum')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_09)
  async mapCurriculum(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.curriculumService.mapCurriculumSubject(body, session.userId);
  }

  /**
   * Get curriculum subject offerings for grade & stream
   */
  @Get('curriculum')
  async getCurriculum(
    @Query('academicYearId') academicYearId: string,
    @Query('gradeId') gradeId: string,
    @Query('streamId') streamId?: string,
  ) {
    return await this.curriculumService.getCurriculumForGrade(academicYearId, gradeId, streamId);
  }

  /**
   * Create physical classroom (IC-05)
   */
  @Post('classrooms')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async createClassroom(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.classroomService.createClassroom(body, session.userId);
  }

  /**
   * List classrooms
   */
  @Get('classrooms')
  async listClassrooms(@Query('roomType') roomType?: string, @Query('building') building?: string) {
    return await this.classroomService.listClassrooms({ roomType, building });
  }

  /**
   * Create draft timetable version (WF-05)
   */
  @Post('timetables')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async createTimetable(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.timetableService.createTimetable(
      body.academicYearId,
      body.termId,
      session.userId,
    );
  }

  /**
   * Schedule slot with IC-05 conflict detection (UC-20)
   */
  @Post('timetables/slots')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async addSlot(@Body() body: any, @CurrentSession() session: SmisSession) {
    return await this.timetableService.addSlot(body, session.userId);
  }

  /**
   * Publish timetable version (WF-05)
   */
  @Post('timetables/:id/publish')
  @RequireActor(ActorCode.ACT_02, ActorCode.ACT_03)
  async publishTimetable(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return await this.timetableService.publishTimetable(id, session.userId);
  }

  /**
   * Get timetable for a section
   */
  @Get('timetables/section/:id')
  async getSectionTimetable(
    @Param('id') sectionId: string,
    @Query('timetableId') timetableId?: string,
  ) {
    return await this.timetableService.getSectionTimetable(sectionId, timetableId);
  }
}
