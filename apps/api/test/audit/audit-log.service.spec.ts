import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AuditLogService, type AuditLogEntry } from '../../src/audit/audit-log.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { ActorCode } from '@mafed/shared';

describe('AuditLogService (SC-21, IC-14, TC-077)', () => {
  let service: AuditLogService;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    mockPrisma = {
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit_123' }),
      },
    } as unknown as PrismaService;

    service = new AuditLogService(mockPrisma);
  });

  it('masks sensitive credentials recursively in beforeState and afterState', () => {
    const rawPayload = {
      username: 'ousman',
      password: 'PlainSecretPassword123!',
      nested: {
        rawToken: 'token_secret_xyz',
        publicNote: 'Approved by Director',
      },
    };

    const masked = service.maskSensitiveData(rawPayload);

    expect(masked.username).toBe('ousman');
    expect(masked.password).toBe('[REDACTED]');
    expect((masked.nested as Record<string, unknown>).rawToken).toBe('[REDACTED]');
    expect((masked.nested as Record<string, unknown>).publicNote).toBe('Approved by Director');
  });

  it('persists audit log entry with masked JSON state', async () => {
    const entry: AuditLogEntry = {
      entityType: 'UserAccount',
      entityId: 'user_456',
      action: 'UPDATE',
      actorCode: ActorCode.ACT_01,
      performedByPersonId: 'person_admin',
      ipAddress: '127.0.0.1',
      beforeState: { status: 'Invited', passwordHash: 'hash_secret' },
      afterState: { status: 'Active', passwordHash: 'hash_secret_new' },
    };

    await service.log(entry);

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        targetEntity: 'UserAccount',
        targetId: 'user_456',
        action: 'UPDATE',
        actorRole: ActorCode.ACT_01,
        beforeRedacted: expect.objectContaining({
          status: 'Invited',
          passwordHash: '[REDACTED]',
        }),
        afterRedacted: expect.objectContaining({
          status: 'Active',
          passwordHash: '[REDACTED]',
        }),
      }),
    });
  });

  it('supports passing dedicated transaction client tx', async () => {
    const mockTx = {
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: 'audit_tx_123' }),
      },
    };

    const entry: AuditLogEntry = {
      entityType: 'StudentMark',
      entityId: 'mark_789',
      action: 'APPROVE',
      actorCode: ActorCode.ACT_06,
    };

    await service.log(entry, mockTx as never);

    expect(mockTx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
  });
});
