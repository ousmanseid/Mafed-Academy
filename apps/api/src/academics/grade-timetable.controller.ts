import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { CurrentSession, RequireActor, RequireAppointment } from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { GradeTimetableService, type SlotInput } from './grade-timetable.service.js';

/** Head of Grade timetable builder: draft, edit periods, publish (one authoritative timetable per grade and term). */
@Controller('gradehead/timetables')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_10)
@RequireAppointment('HeadOfGrade')
export class GradeTimetableController {
  constructor(private readonly timetables: GradeTimetableService) {}

  @Get()
  overview(
    @Query('gradeId') gradeId: string | undefined,
    @Query('academicYearId') academicYearId: string | undefined,
    @CurrentSession() session: SmisSession,
  ) {
    return this.timetables.overview(session.personId, { gradeId: gradeId || undefined, academicYearId: academicYearId || undefined });
  }

  @Post()
  createDraft(@Body() body: { gradeId: string; academicYearId: string; termId: string }, @CurrentSession() session: SmisSession) {
    return this.timetables.createDraft(session.personId, session.userId, body ?? ({} as any));
  }

  @Get(':id')
  detail(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.timetables.detail(session.personId, id);
  }

  @Delete(':id')
  discard(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.timetables.discardDraft(session.personId, session.userId, id);
  }

  @Post(':id/slots')
  addSlot(@Param('id') id: string, @Body() body: SlotInput, @CurrentSession() session: SmisSession) {
    return this.timetables.addSlot(session.personId, session.userId, id, body ?? {});
  }

  @Patch(':id/slots/:slotId')
  updateSlot(@Param('id') id: string, @Param('slotId') slotId: string, @Body() body: SlotInput, @CurrentSession() session: SmisSession) {
    return this.timetables.updateSlot(session.personId, session.userId, id, slotId, body ?? {});
  }

  @Delete(':id/slots/:slotId')
  deleteSlot(@Param('id') id: string, @Param('slotId') slotId: string, @CurrentSession() session: SmisSession) {
    return this.timetables.deleteSlot(session.personId, session.userId, id, slotId);
  }

  @Post(':id/publish')
  publish(@Param('id') id: string, @CurrentSession() session: SmisSession) {
    return this.timetables.publish(session.personId, session.userId, id);
  }
}
