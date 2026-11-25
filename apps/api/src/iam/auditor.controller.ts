import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ActorCode } from '@mafed/shared';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { RequireActor } from '../auth/decorators/auth.decorators.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { IamService } from './iam.service.js';

@Controller('auditor')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_16, ActorCode.ACT_01)
export class AuditorController {
  constructor(
    private readonly iamService: IamService,
    private readonly auditService: AuditLogService,
  ) {}

  @Get('overview')
  async getOverview() {
    return this.iamService.getAuditorOverview();
  }

  @Get('audit')
  async getAuditLogs(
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
      limit: limit ? Number(limit) : 200,
    });
    return { logs, total: logs.length };
  }
}

@Controller('audit')
@UseGuards(SmisAuthzGuard)
@RequireActor(ActorCode.ACT_01, ActorCode.ACT_16)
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
    });
    return { logs, total: logs.length };
  }
}
