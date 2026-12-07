import {
  Controller,
  Get,
  Put,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { SystemConfigService } from './system-config.service.js';
import { SmisAuthzGuard } from '../auth/guards/smis-authz.guard.js';
import { RequireActor, CurrentSession } from '../auth/decorators/auth.decorators.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { ActorCode, Errors } from '@mafed/shared';
import type { SmisSession } from '../auth/session.service.js';

export interface UpdateConfigDto {
  value: unknown;
  description?: string;
}

@Controller('system-configs')
@UseGuards(SmisAuthzGuard)
export class SystemConfigController {
  constructor(
    private readonly configService: SystemConfigService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Retrieves all institutional system configurations (MOD-01, MOD-12)
   * Restricted to Super Admin (ACT-01) so config secrets and newsletter subscriber data are protected.
   */
  @RequireActor(ActorCode.ACT_01)
  @Get()
  async getAll(): Promise<Record<string, unknown>> {
    const configs = await this.prisma.systemConfig.findMany({
      orderBy: { key: 'asc' },
    });

    const dict: Record<string, unknown> = {};
    for (const item of configs) {
      // Existing consumers (and the legacy rows) expose the scalar `value`;
      // the Prisma schema stores the same data in `valueJson`.
      const legacyItem = item as typeof item & { value?: unknown };
      dict[item.key] = legacyItem.value !== undefined ? legacyItem.value : item.valueJson;
    }
    return dict;
  }

  /**
   * Retrieves a specific configuration key
   */
  @RequireActor(ActorCode.ACT_01)
  @Get(':key')
  async getByKey(@Param('key') key: string): Promise<{ key: string; value: unknown }> {
    const val = await this.configService.get<unknown>(key, null);
    if (val === null) {
      // SC-08: Uniform 404
      throw Errors.notFound('The requested configuration key was not found.');
    }
    return { key, value: val };
  }

  /**
   * Updates an institutional configuration setting
   * Strictly restricted to Super Admin (ACT-01)
   */
  @RequireActor(ActorCode.ACT_01)
  @Put(':key')
  @HttpCode(HttpStatus.OK)
  async updateConfig(
    @Param('key') key: string,
    @Body() body: UpdateConfigDto,
    @CurrentSession() session: SmisSession,
  ): Promise<{ success: boolean; key: string; value: unknown }> {
    if (body.value === undefined) {
      throw Errors.validation('A new configuration value is required.');
    }

    const previousValue = await this.configService.get<unknown>(key, null);

    await this.configService.set(key, body.value, session.personId, body.description);

    await this.audit.log({
      entityType: 'SystemConfig',
      entityId: key,
      action: 'UPDATE',
      actorCode: session.actorCode,
      performedByPersonId: session.personId,
      beforeState: { value: previousValue },
      afterState: { value: body.value },
    });

    return { success: true, key, value: body.value };
  }
}
