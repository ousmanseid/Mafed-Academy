import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SystemConfigController } from '../../src/config/system-config.controller.js';
import { SystemConfigService } from '../../src/config/system-config.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('SystemConfigController Super Admin Governance (MOD-01, MOD-12, BR-034)', () => {
  let controller: SystemConfigController;
  let mockService: SystemConfigService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  const mockAdminSession: SmisSession = {
    id: 'sess_admin',
    userId: 'u_admin',
    personId: 'p_admin',
    actorCode: ActorCode.ACT_01,
    roles: ['Super Admin'],
    permissions: ['system:configure'],
    mfaVerified: true,
    createdAt: new Date(),
    lastActivityAt: new Date(),
  };

  beforeEach(() => {
    mockService = {
      get: vi.fn(),
      set: vi.fn().mockResolvedValue(undefined),
    } as unknown as SystemConfigService;

    mockPrisma = {
      systemConfig: {
        findMany: vi.fn().mockResolvedValue([
          { key: 'PASSING_SCORE_PERCENTAGE', value: 50 },
          { key: 'CLASSROOM_SEAT_CEILING_DEFAULT', value: 35 },
        ]),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    controller = new SystemConfigController(mockService, mockPrisma, mockAudit);
  });

  it('retrieves all configurations in a dictionary format', async () => {
    const result = await controller.getAll();
    expect(result['PASSING_SCORE_PERCENTAGE']).toBe(50);
    expect(result['CLASSROOM_SEAT_CEILING_DEFAULT']).toBe(35);
  });

  it('retrieves specific configuration key', async () => {
    vi.spyOn(mockService, 'get').mockResolvedValue(50 as never);

    const result = await controller.getByKey('PASSING_SCORE_PERCENTAGE');
    expect(result.key).toBe('PASSING_SCORE_PERCENTAGE');
    expect(result.value).toBe(50);
  });

  it('throws uniform 404 when key is not found', async () => {
    vi.spyOn(mockService, 'get').mockResolvedValue(null as never);

    await expect(controller.getByKey('UNKNOWN_KEY')).rejects.toThrow(SmisDomainError);
  });

  it('updates configuration key and writes audit record', async () => {
    vi.spyOn(mockService, 'get').mockResolvedValue(50 as never);

    const result = await controller.updateConfig(
      'PASSING_SCORE_PERCENTAGE',
      { value: 55, description: 'Updated for academic term' },
      mockAdminSession,
    );

    expect(result.success).toBe(true);
    expect(result.value).toBe(55);
    expect(mockService.set).toHaveBeenCalledWith(
      'PASSING_SCORE_PERCENTAGE',
      55,
      mockAdminSession.personId,
      'Updated for academic term',
    );
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'SystemConfig',
        entityId: 'PASSING_SCORE_PERCENTAGE',
        action: 'UPDATE',
      }),
    );
  });
});
