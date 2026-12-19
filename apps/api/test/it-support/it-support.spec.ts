import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { ItSupportService } from '../../src/it-support/it-support.service.js';
import type { SmisSession } from '../../src/auth/session.service.js';

describe('Stage 4 IT Support Operations Service (ACT-14)', () => {
  const itSession = {
    sessionId: 'sess-it-1',
    userId: 'user-it-1',
    personId: 'person-it-1',
    actorCode: ActorCode.ACT_14,
    roles: [ActorCode.ACT_14],
    permissions: [],
    appointments: [],
    impersonatorId: null,
    expiresAt: new Date(Date.now() + 3600_000),
  } as unknown as SmisSession;

  let prisma: any;
  let audit: any;
  let accountService: any;
  let mailer: any;
  let health: any;
  let staffProfile: any;
  let service: ItSupportService;

  beforeEach(() => {
    prisma = {
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
      supportTicket: {
        count: vi.fn().mockResolvedValue(5),
        create: vi.fn().mockResolvedValue({ id: 'tkt-1', ticketCode: 'TKT-2026-0006', category: 'Network' }),
        findUnique: vi.fn().mockResolvedValue({ id: 'tkt-1', status: 'Open' }),
        update: vi.fn().mockResolvedValue({ id: 'tkt-1', status: 'Resolved' }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      itWorkstation: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 'ws-1', assetTag: 'WS-LAB1-01', labOrLocation: 'ICT Lab 1' }),
      },
      networkAccessPoint: { findMany: vi.fn().mockResolvedValue([]), upsert: vi.fn() },
      hardwareAsset: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
      softwareLicense: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
      userAccount: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn().mockResolvedValue({}),
        count: vi.fn().mockResolvedValue(0),
      },
      activationToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({ id: 'tok-1' }),
      },
      session: { count: vi.fn().mockResolvedValue(3) },
      outboxEvent: { count: vi.fn().mockResolvedValue(0) },
      auditLog: { count: vi.fn().mockResolvedValue(120) },
    };
    audit = { log: vi.fn().mockResolvedValue(undefined) };
    accountService = {
      generateSecureToken: vi.fn().mockReturnValue({
        rawToken: 'raw-hex-token',
        tokenHash: 'sha256-hash',
        expiresAt: new Date(Date.now() + 86400_000),
      }),
    };
    mailer = {
      isConfigured: vi.fn().mockReturnValue(false),
      sendActivationInvite: vi.fn().mockResolvedValue({ sent: false, status: 'SMTP_NOT_CONFIGURED' }),
    };
    health = {
      getReadiness: vi.fn().mockResolvedValue({ status: 'ok', checks: { database: { status: 'up' } } }),
    };
    staffProfile = {
      getMyProfile: vi.fn().mockResolvedValue({ fullName: 'IT Officer' }),
      updateMyContact: vi.fn().mockResolvedValue({ phone: '+251911000014' }),
    };

    service = new ItSupportService(prisma, audit, accountService, mailer, health, staffProfile);
  });

  it('registers physical workstation in it_workstation table (no SystemConfig blob)', async () => {
    const ws = await service.registerWorkstation(
      { assetTag: 'ws-lab1-01', hostname: 'lab1-pc01', labOrLocation: 'ICT Lab 1', osVersion: 'Ubuntu 24.04' },
      itSession,
    );
    expect(ws.assetTag).toBe('WS-LAB1-01');
    expect(prisma.itWorkstation.create).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalled();
  });

  it('blocks IT Support from issuing recovery links for SuperAdmin/Director/protected accounts (SC-05)', async () => {
    prisma.userAccount.findUnique.mockResolvedValue({
      id: 'usr-super',
      username: 'superadmin',
      email: 'super@mafed.edu.et',
      status: 'Active',
      person: { firstName: 'Super', lastName: 'Admin', primaryEmail: 'super@mafed.edu.et' },
      userRoles: [{ role: { code: ActorCode.ACT_01, name: 'Super Admin' } }],
    });

    await expect(service.issueSupervisedRecoveryLink('usr-super', itSession)).rejects.toThrow(/SC-05/i);
    expect(prisma.activationToken.create).not.toHaveBeenCalled();

    prisma.userAccount.findUnique.mockResolvedValue({
      id: 'usr-protected',
      username: 'protected.officer',
      isProtected: true,
      email: 'protected@mafed.edu.et',
      status: 'Active',
      person: { firstName: 'Protected', lastName: 'User', primaryEmail: 'protected@mafed.edu.et' },
      userRoles: [{ role: { code: ActorCode.ACT_07, name: 'IT Lead' } }],
    });
    await expect(service.issueSupervisedRecoveryLink('usr-protected', itSession)).rejects.toThrow(/SC-05/i);
  });

  it('hashes recovery token in ActivationToken for regular teacher account and never exposes plaintext', async () => {
    prisma.userAccount.findUnique.mockResolvedValue({
      id: 'usr-t1',
      username: 'teacher.math',
      email: 'teacher@mafed.edu.et',
      status: 'Locked',
      person: { firstName: 'Hanna', lastName: 'Alemu', primaryEmail: 'teacher@mafed.edu.et' },
      userRoles: [{ role: { code: ActorCode.ACT_08, name: 'Teacher' } }],
    });

    const result = await service.issueSupervisedRecoveryLink('usr-t1', itSession, '127.0.0.1');
    expect(prisma.activationToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tokenHash: 'sha256-hash',
          purpose: 'Recovery',
        }),
      }),
    );
    expect((result as any).rawToken).toBeUndefined();
    expect(result.emailDeliveryStatus).toBe('SMTP_NOT_CONFIGURED');
  });

  it('returns real SystemHealthService readiness and runtime telemetry without hardcoded mocks', async () => {
    const telemetry = await service.getTelemetry();
    expect(telemetry.readiness.status).toBe('ok');
    expect(telemetry.database.activeSessionsCount).toBe(3);
    expect(telemetry.database.totalAuditLogsCount).toBe(120);
    expect(telemetry.runtime.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});
