import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { RequireActor } from '../auth/decorators/auth.decorators.js';
import { AuditLogService } from '../audit/audit-log.service.js';

@Controller('audit')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_01)
export class SharedAuditController {
  constructor(private readonly auditService: AuditLogService) {}

  @Get()
  async listAudit(
    @Query('targetEntity') targetEntity?: string,
    @Query('eventCategory') eventCategory?: string,
    @Query('action') action?: string,
    @Query('actorRole') actorRole?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    const logs = await this.auditService.queryLogs({
      targetEntity,
      eventCategory,
      action,
      actorRole,
      search,
      limit: limit ? Number(limit) : 150,
      withStates: false,
    });
    // The page lists one line per row (label and summary); the before/after states are read on /superadmin/audit.
    const lines = logs.map(({ beforeRedacted: _before, afterRedacted: _after, ...line }) => line);
    return { logs: lines, total: lines.length };
  }
}
