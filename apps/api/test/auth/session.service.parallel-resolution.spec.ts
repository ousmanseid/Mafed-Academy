import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { ActorCode } from '@mafed/shared';
import { SessionService } from '../../src/auth/session.service.js';

/**
 * Full session resolution (first request after the short resolved-session cache lapses) reads the
 * session, role grants, role permissions and appointments concurrently instead of as one deep,
 * level-by-level nested include. Validation semantics must be unchanged.
 */
describe('SessionService parallel session resolution', () => {
  const token = 'tok-parallel-1';
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const now = Date.now();

  function buildPrisma(opts: {
    sessionRow?: Record<string, unknown> | null;
    roles: Array<{ id: string; code: string }>;
    appointments?: any[];
  }) {
    const row =
      opts.sessionRow === null
        ? null
        : {
            id: 'sess-1',
            tokenHash,
            userId: 'u-1',
            revokedAt: null,
            revokeReason: null,
            createdAt: new Date(now - 60_000),
            lastActivityAt: new Date(now - 10_000),
            expiresAt: new Date(now + 3_600_000),
            ipAddress: null,
            userAgent: null,
            user: {
              id: 'u-1',
              personId: 'p-1',
              username: 'teacher.one',
              email: 't@example.org',
              status: 'Active',
              mustChangePassword: false,
              person: { firstName: 'Abebe', lastName: 'Kebede', primaryEmail: null },
            },
            ...(opts.sessionRow ?? {}),
          };
    return {
      session: {
        findUnique: vi.fn().mockResolvedValue(row),
        update: vi.fn().mockResolvedValue(null),
      },
      userRole: {
        findMany: vi.fn().mockResolvedValue(
          opts.roles.map((r) => ({ id: r.id, role: { id: `role-${r.code}`, code: r.code, name: `Role ${r.code}` } })),
        ),
      },
      rolePermission: {
        findMany: vi.fn().mockResolvedValue([
          { role: { code: ActorCode.ACT_08 }, permission: { code: 'mark:enter' } },
          { role: { code: ActorCode.ACT_09 }, permission: { code: 'mark:moderate' } },
          { role: { code: ActorCode.ACT_10 }, permission: { code: 'pastoral:review' } },
        ]),
      },
      appointment: { findMany: vi.fn().mockResolvedValue(opts.appointments ?? []) },
    };
  }

  const serviceFor = (prisma: any) =>
    new SessionService({ get: vi.fn().mockReturnValue(undefined) } as unknown as ConfigService, prisma);

  const activeDeptHead = {
    id: 'apt-1',
    employeeId: 'e-1',
    appointmentType: 'DepartmentHead',
    departmentId: 'dept-math',
    gradeId: null,
    sectionId: null,
    startDate: new Date(now - 86_400_000),
    endDate: new Date(now + 86_400_000),
    status: 'Active',
  };

  it('issues the session, role, permission and appointment reads concurrently', async () => {
    const prisma = buildPrisma({ roles: [{ id: 'ur-1', code: ActorCode.ACT_08 }] });
    const gates: Array<() => void> = [];
    for (const fn of [
      prisma.session.findUnique,
      prisma.userRole.findMany,
      prisma.rolePermission.findMany,
      prisma.appointment.findMany,
    ]) {
      const impl = fn.getMockImplementation()!;
      fn.mockImplementation((...args: unknown[]) => new Promise((resolve) => gates.push(() => resolve(impl(...args)))));
    }

    const pending = serviceFor(prisma).getSession(token);
    await new Promise((r) => setTimeout(r, 0));
    expect(gates).toHaveLength(4);
    gates.forEach((open) => open());

    const session = await pending;
    expect(session.actorCode).toBe(ActorCode.ACT_08);
    expect(session.permissions).toEqual(['mark:enter']);
    // The session lookup no longer drags the role/permission tree through a nested include.
    expect(prisma.session.findUnique.mock.calls[0][0].include.user.include).toEqual({ person: true });
    expect(prisma.userRole.findMany.mock.calls[0][0]).toMatchObject({
      where: { revokedAt: null, user: { sessions: { some: { tokenHash } } } },
      orderBy: { assignedAt: 'asc' },
    });
  });

  it('grants an appointed leadership role and its permissions only with an active appointment', async () => {
    const appointed = await serviceFor(
      buildPrisma({ roles: [{ id: 'ur-1', code: ActorCode.ACT_08 }], appointments: [activeDeptHead] }),
    ).getSession(token);
    expect(appointed.roles).toEqual([ActorCode.ACT_08, ActorCode.ACT_09]);
    expect(new Set(appointed.permissions)).toEqual(new Set(['mark:enter', 'mark:moderate']));
    expect(appointed.appointments).toHaveLength(1);

    const unappointed = await serviceFor(
      buildPrisma({
        roles: [
          { id: 'ur-1', code: ActorCode.ACT_08 },
          { id: 'ur-2', code: ActorCode.ACT_09 },
        ],
      }),
    ).getSession(token);
    expect(unappointed.roles).toEqual([ActorCode.ACT_08]);
    expect(unappointed.permissions).toEqual(['mark:enter']);
  });

  it('still rejects missing and revoked sessions even though role reads returned data', async () => {
    await expect(
      serviceFor(buildPrisma({ sessionRow: null, roles: [{ id: 'ur-1', code: ActorCode.ACT_08 }] })).getSession(token),
    ).rejects.toThrow(/Invalid or expired session/);

    await expect(
      serviceFor(
        buildPrisma({ sessionRow: { revokedAt: new Date() }, roles: [{ id: 'ur-1', code: ActorCode.ACT_08 }] }),
      ).getSession(token),
    ).rejects.toThrow(/Invalid or expired session/);
  });

  it('still revokes an idle session instead of reviving it', async () => {
    const prisma = buildPrisma({
      sessionRow: { lastActivityAt: new Date(now - 31 * 60_000) },
      roles: [{ id: 'ur-1', code: ActorCode.ACT_08 }],
    });
    await expect(serviceFor(prisma).getSession(token)).rejects.toThrow(/inactivity/);
    expect(prisma.session.update).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
      data: expect.objectContaining({ revokeReason: 'IdleTimeout' }),
    });
  });

  it('rejects an account with no active role', async () => {
    await expect(serviceFor(buildPrisma({ roles: [] })).getSession(token)).rejects.toThrow(/no active institutional role/);
  });
});
