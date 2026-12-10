import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import {
  CurrentSession,
  PublicRoute,
  RequireActor,
  SkipSessionHydration,
} from '../auth/decorators/auth.decorators.js';
import type { SmisSession } from '../auth/session.service.js';
import { SchoolReferenceService, type SchoolReferenceInput } from './school-reference.service.js';

/**
 * Previous-school reference list. Public search for the admission form (filtered by level); management by the
 * Registrar (ACT-04) and Super Admin (ACT-01).
 */
@Controller('admissions/school-references')
@UseGuards(SmisAuthzGuard)
export class SchoolReferenceController {
  constructor(private readonly schools: SchoolReferenceService) {}

  /** Public: active schools of one level (PRIMARY for Grade 9 applicants, SECONDARY for Grades 10–12) by name. */
  @Get()
  @PublicRoute()
  @SkipSessionHydration()
  async search(@Query() query: { level?: string; q?: string; limit?: string }) {
    return await this.schools.searchPublic(query);
  }

  @Get('manage')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_01)
  async list(@Query() query: { level?: string; q?: string; includeInactive?: string }) {
    return await this.schools.listForStaff(query);
  }

  @Get('unlisted')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_01)
  async unlisted() {
    return await this.schools.listUnlisted();
  }

  @Post('unlisted/resolve')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_01)
  async resolveUnlisted(
    @Body() body: { name?: string; level?: string; schoolReferenceId?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.schools.resolveUnlisted(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Post('import')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_01)
  async importMany(
    @Body() body: { schools?: SchoolReferenceInput[]; source?: string },
    @CurrentSession() session: SmisSession,
  ) {
    return await this.schools.importMany(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Post()
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_01)
  async create(@Body() body: SchoolReferenceInput, @CurrentSession() session: SmisSession) {
    return await this.schools.create(body, { userId: session.userId, actorCode: session.actorCode });
  }

  @Patch(':id')
  @RequireActor(ActorCode.ACT_04, ActorCode.ACT_01)
  async update(
    @Param('id') id: string,
    @Body() body: SchoolReferenceInput,
    @CurrentSession() session: SmisSession,
  ) {
    return await this.schools.update(id, body, { userId: session.userId, actorCode: session.actorCode });
  }
}
