import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { AuthController } from '../../src/auth/auth.controller.js';

/**
 * GET /auth/me gates every authenticated page. Its independent reads must run concurrently,
 * and the leadership-role gating (ACT-09/ACT-10 only with an active appointment) must hold.
 */
describe('AuthController GET /auth/me', () => {
  const session: any = {
    userId: 'u-1',
    personId: 'p-1',
    actorCode: ActorCode.ACT_08,
    roleTitle: 'Teacher',
  };

  const permissionRows = [
    { role: { code: ActorCode.ACT_08 }, permission: { code: 'mark:enter' } },
    { role: { code: ActorCode.ACT_09 }, permission: { code: 'mark:moderate' } },
    { role: { code: ActorCode.ACT_10 }, permission: { code: 'pastoral:review' } },
  ];

  function buildPrisma(opts: { roles: string[]; appointments: any[] }) {
    return {
      userAccount: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u-1',
          personId: 'p-1',
          username: 'teacher.one',
          email: 't@example.org',
          phone: null,
          department: null,
          status: 'Active',
          mustChangePassword: false,
          mfaEnabled: false,
          lastLoginAt: null,
          person: { firstName: 'Abebe', middleName: '', lastName: 'Kebede', primaryPhone: '', primaryEmail: null },
        }),
      },
      userRole: {
        findMany: vi.fn().mockResolvedValue(
          opts.roles.map((code) => ({ role: { code, name: `Role ${code}` } })),
        ),
      },
      rolePermission: { findMany: vi.fn().mockResolvedValue(permissionRows) },
      appointment: {
        findMany: vi.fn().mockResolvedValue(opts.appointments),
        count: vi.fn().mockResolvedValue(opts.appointments.length),
      },
      department: { findMany: vi.fn().mockResolvedValue([]) },
      grade: { findMany: vi.fn().mockResolvedValue([]) },
    };
  }

  const controllerFor = (prisma: any) =>
    new AuthController({} as any, {} as any, {} as any, {} as any, prisma, {} as any);

  it('drops an unappointed leadership role and its permissions', async () => {
    const prisma = buildPrisma({ roles: [ActorCode.ACT_08, ActorCode.ACT_09], appointments: [] });
    const { user } = await controllerFor(prisma).me(session);

    expect(user.actorCode).toBe(ActorCode.ACT_08);
    expect(user.roles).toEqual([ActorCode.ACT_08]);
    expect(user.permissions).toEqual(['mark:enter']);
  });

  it('grants the leadership role and its permissions with an active appointment', async () => {
    const prisma = buildPrisma({
      roles: [ActorCode.ACT_08],
      appointments: [
        {
          id: 'a-1',
          employeeId: 'e-1',
          appointmentType: 'DepartmentHead',
          departmentId: null,
          gradeId: null,
          sectionId: null,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2027-12-31'),
          status: 'Active',
        },
      ],
    });
    const { user } = await controllerFor(prisma).me(session);

    expect(user.roles).toEqual([ActorCode.ACT_08, ActorCode.ACT_09]);
    expect(new Set(user.permissions)).toEqual(new Set(['mark:enter', 'mark:moderate']));
    expect(user.permissions).not.toContain('pastoral:review');
    expect(user.appointments).toHaveLength(1);
  });

  it('issues the account, role, permission and appointment reads concurrently', async () => {
    const prisma = buildPrisma({ roles: [ActorCode.ACT_08], appointments: [] });
    const gates: Array<() => void> = [];
    const gate = (fn: ReturnType<typeof vi.fn>) => {
      const impl = fn.getMockImplementation();
      fn.mockImplementation((...args: unknown[]) =>
        new Promise((resolve) => gates.push(() => resolve(impl!(...args)))),
      );
    };
    gate(prisma.userAccount.findUnique);
    gate(prisma.userRole.findMany);
    gate(prisma.rolePermission.findMany);
    gate(prisma.appointment.findMany);
    gate(prisma.appointment.count);

    const pending = controllerFor(prisma).me(session);
    await new Promise((r) => setTimeout(r, 0));
    expect(gates).toHaveLength(5);
    gates.forEach((open) => open());
    await expect(pending).resolves.toMatchObject({ authenticated: true });
  });

  it('rejects when the account no longer exists', async () => {
    const prisma = buildPrisma({ roles: [], appointments: [] });
    prisma.userAccount.findUnique.mockResolvedValue(null);
    await expect(controllerFor(prisma).me(session)).rejects.toThrow();
  });
});
