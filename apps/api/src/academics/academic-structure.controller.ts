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
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  SkipSessionHydration,
  RequireActor,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { AcademicYearService } from './academic-year.service.js';
import { AcademicYearDeletionService } from './academic-year-deletion.service.js';
import { CurriculumService } from './curriculum.service.js';
import { CourseManagementService } from './course-management.service.js';
import { ClassroomService } from './classroom.service.js';
import { TimetableService } from './timetable.service.js';
import { GradeTimetableService } from './grade-timetable.service.js';
import { RealtimeService } from '../events/realtime.service.js';
import { EpochCache } from '../common/epoch-cache.js';
import { bumpSyncEpoch } from '../common/sync-epoch.js';

@Controller('academics')
@UseGuards(SmisAuthzGuard)
export class AcademicStructureController {
  // Reference lists shared by every portal; cleared immediately on any academics write via bumpSyncEpoch.
  private readonly refCache = new EpochCache<unknown>(['academics'], 30_000, 16);

  constructor(
    private readonly academicYearService: AcademicYearService,
    private readonly curriculumService: CurriculumService,
    private readonly classroomService: ClassroomService,
    private readonly timetableService: TimetableService,
    private readonly gradeTimetables: GradeTimetableService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly courses?: CourseManagementService,
    @Optional() private readonly yearDeletion?: AcademicYearDeletionService,
  ) { }

  // ==========================================
  // ACADEMIC YEARS & TERMS
  // ==========================================

  @Get('years')
  @PublicRoute()
  @SkipSessionHydration()
  async listYears() {
    return await this.refCache.get('years:all', () => this.academicYearService.listAcademicYears());
  }

  @Post('years')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_05, ActorCode.ACT_03)
  async createYear(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.createAcademicYear(body, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Patch('years/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateYear(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.updateAcademicYear(id, body, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  /** What deleting this year would do, or why it is refused. */
  @Get('years/:id/deletion')
  @RequireActor(ActorCode.ACT_04)
  async previewYearDeletion(@Param('id', ParseUUIDPipe) id: string) {
    const { moves: _moves, ...plan } = await this.yearDeletion!.preview(id);
    return plan;
  }

  /** Only a future year without school work. `students` is the number the Registrar saw go back. */
  @Delete('years/:id')
  @RequireActor(ActorCode.ACT_04)
  async deleteYear(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('students') students: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.yearDeletion!.delete(id, students, session.userId);
  }

  @Get('years/current')
  @PublicRoute()
  @SkipSessionHydration()
  async getCurrentYear() {
    return await this.refCache.get('years:current', () => this.academicYearService.getCurrentAcademicYear());
  }

  @Post('years/:id/set-current')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03)
  async setCurrentYear(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.setCurrentAcademicYear(id, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Patch('years/:id/set-current')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async patchSetCurrentYear(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.setCurrentAcademicYear(id, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Post('years/:id/activate')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async activateYear(
    @Param('id') id: string,
    @Body() body: { makeCurrent?: boolean },
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.activateAcademicYear(id, Boolean(body?.makeCurrent), session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Post('years/:id/close')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async closeYear(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.closeAcademicYear(id, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Post('years/:id/semesters')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03)
  async ensureYearSemesters(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.ensureStandardSemesters(id, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Post('terms')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_05, ActorCode.ACT_03)
  async createTerm(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.createTerm(body, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Post('years/terms')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03)
  async createYearTerm(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.academicYearService.createTerm(body, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  // ==========================================
  // GRADES, STREAMS & SECTIONS
  // ==========================================

  @Get('grades')
  @PublicRoute()
  @SkipSessionHydration()
  async listGrades(@Query('includeInactive') includeInactive?: string) {
    const flag = includeInactive === 'true';
    return await this.refCache.get(`grades:${flag ? 1 : 0}`, () => this.curriculumService.listGrades(flag));
  }

  @Post('grades')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async createGrade(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.curriculumService.createGrade(body, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Patch('grades/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateGrade(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    const out = await this.curriculumService.updateGrade(id, body, session.userId);
    bumpSyncEpoch('academics');
    return out;
  }

  @Get('streams')
  @PublicRoute()
  @SkipSessionHydration()
  async listStreams() {
    return await this.refCache.get('streams:all', () => this.curriculumService.listStreams());
  }

  @Get('sections')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
    ActorCode.ACT_05,
    ActorCode.ACT_07,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
  )
  async listSections(
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return await this.curriculumService.listSections({
      academicYearId,
      gradeId,
      includeInactive: includeInactive === 'true',
    });
  }

  @Post('sections')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async createSection(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.curriculumService.createSection(body, session.userId);
  }

  @Patch('sections/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateSection(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.curriculumService.updateSection(id, body, session.userId);
  }

  // ==========================================
  // DEPARTMENTS, SUBJECTS & CURRICULUM
  // ==========================================

  @Get('departments')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
    ActorCode.ACT_05,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
  )
  async listDepartments() {
    return await this.curriculumService.listDepartments();
  }

  @Post('departments')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_05, ActorCode.ACT_03)
  async createDepartment(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.curriculumService.createDepartment(body, session.userId);
  }

  @Get('subjects')
  @RequireActor(
    ActorCode.ACT_04,
    ActorCode.ACT_03,
    ActorCode.ACT_02,
    ActorCode.ACT_01,
    ActorCode.ACT_05,
    ActorCode.ACT_08,
    ActorCode.ACT_09,
    ActorCode.ACT_10,
    ActorCode.ACT_11,
    ActorCode.ACT_12,
  )
  async listSubjects(
    @Query('departmentId') departmentId?: string,
    @Query('includeInactive') includeInactive?: string,
    @Query('gradeId') gradeId?: string,
  ) {
    return await this.curriculumService.listSubjects({
      departmentId: departmentId || undefined,
      includeInactive: includeInactive === 'true',
      gradeId: gradeId || undefined,
    });
  }

  @Post('subjects')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_05, ActorCode.ACT_03, ActorCode.ACT_09)
  async createSubject(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (session.actorCode === ActorCode.ACT_09) {
      await this.curriculumService.assertDepartmentHeadAuthorized(session.userId, { departmentId: body?.departmentId });
    }
    return await this.curriculumService.createSubject(body, session.userId);
  }

  @Patch('subjects/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateSubject(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.curriculumService.updateSubject(id, body, session.userId);
  }

  @Delete('subjects/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async deleteSubject(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.curriculumService.deleteSubject(id, session.userId);
  }

  @Post('curriculum')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_05, ActorCode.ACT_03, ActorCode.ACT_09)
  async mapCurriculum(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    if (session.actorCode === ActorCode.ACT_09) {
      await this.curriculumService.assertDepartmentHeadAuthorized(session.userId, { subjectId: body?.subjectId });
    }
    return await this.curriculumService.mapCurriculumSubject(body, session.userId);
  }

  /**
   * Registrar course storage: registered courses of a year filtered by grade / stream / section / department /
   * search, with enrolled students and academic status, plus the grade's unregistered subjects.
   */
  @Get('course-storage')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03)
  async getCourseStorage(
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('streamId') streamId?: string,
    @Query('sectionId') sectionId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('q') q?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    if (!this.courses) throw Errors.internal('Course management is unavailable.');
    return {
      success: true,
      data: await this.courses.getCourseStorage({
        academicYearId,
        gradeId,
        streamId,
        sectionId,
        departmentId,
        q,
        includeInactive: includeInactive === 'true',
      }),
    };
  }

  /** Registrar course registration: the selected grade subjects become the grade's (or a section's) courses. */
  @Post('course-registrations')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async registerGradeCourses(@Body() body: any, @CurrentSession() session: SmisSession) {
    if (!this.courses) throw Errors.internal('Course management is unavailable.');
    return { success: true, data: await this.courses.registerGradeCourses(body ?? {}, session.userId, session.actorCode) };
  }

  /** Registrar drag-and-drop arrangement of a grade's (or section's) courses, saved exactly as arranged. */
  @Put('course-arrangement')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async saveCourseArrangement(@Body() body: any, @CurrentSession() session: SmisSession) {
    if (!this.courses) throw Errors.internal('Course management is unavailable.');
    return {
      success: true,
      data: await this.courses.saveCourseArrangement({ ...(body ?? {}), removeMissing: body?.removeMissing !== false }, session.userId, session.actorCode),
    };
  }

  @Get('curriculum/coverage')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_05, ActorCode.ACT_03, ActorCode.ACT_09)
  async getCurriculumCoverage(@Query('academicYearId') academicYearId?: string) {
    return await this.curriculumService.getCurriculumCoverage(academicYearId || undefined);
  }

  @Get('curriculum')
  @PublicRoute()
  @SkipSessionHydration()
  async getCurriculum(
    @Query('academicYearId') academicYearId?: string,
    @Query('gradeId') gradeId?: string,
    @Query('streamId') streamId?: string,
    @Query('includeInactive') includeInactive?: string,
    @Query('semester') semester?: string,
  ) {
    return await this.curriculumService.getCurriculumForGrade(
      academicYearId,
      gradeId,
      streamId,
      semester,
      includeInactive === 'true',
    );
  }

  /** Registrar: activate / deactivate a grade's subject, or change its periods and marks. */
  @Patch('curriculum/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async updateCurriculum(
    @Param('id') id: string,
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.curriculumService.updateCurriculumItem(id, body ?? {}, session.userId);
  }

  /** Registrar: apply the standard grade course catalog to an academic year (idempotent). */
  @Post('curriculum/apply-catalog')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async applyCatalog(
    @Body() body: { academicYearId?: string },
    @CurrentSession() session: SmisSession,
  ) {
    if (!body?.academicYearId) throw Errors.validation('Choose the academic year.');
    return await this.curriculumService.applyStandardCatalog(body.academicYearId, session.userId);
  }

  @Delete('curriculum/:id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async removeCurriculum(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.curriculumService.removeCurriculumItem(id, session.userId);
  }

  // ==========================================
  // CLASSROOMS & TIMETABLES
  // ==========================================

  @Post('classrooms')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_01)
  async createClassroom(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.classroomService.createClassroom(body, session.userId);
  }

  @Get('classrooms')
  async listClassrooms(
    @Query('roomType') roomType?: string,
    @Query('building') building?: string,
  ) {
    return await this.classroomService.listClassrooms({ roomType, building });
  }

  @Post('timetables')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_05, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03)
  async createTimetable(
    @Body() body: { academicYearId: string; termId: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.timetableService.createTimetable(
      body.academicYearId,
      body.termId,
      session.userId,
    );
  }

  @Post('timetables/slots')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_05, ActorCode.ACT_02, ActorCode.ACT_01, ActorCode.ACT_03)
  async addSlot(
    @Body() body: any,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.timetableService.addSlot(body, session.userId);
  }

  @Post('timetables/:id/publish')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_02, ActorCode.ACT_05, ActorCode.ACT_01, ActorCode.ACT_03)
  async publishTimetable(
    @Param('id') id: string,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.timetableService.publishTimetable(id, session.userId);
  }

  /**
   * The live published timetable of a section (the same record students, guardians and teachers see).
   * Students and guardians use students/me/timetable, which is scoped to their own enrollment.
   */
  @Get('timetables/section/:id')
  @RequireActor(
    ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04, ActorCode.ACT_05,
    ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10, ActorCode.ACT_14,
  )
  async getSectionTimetable(@Param('id') sectionId: string) {
    return await this.gradeTimetables.sectionTimetable(sectionId);
  }
}
