import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { SessionService } from '../../src/auth/session.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('SessionService (SC-09, SC-11, SR-01)', () => {
  let service: SessionService;
  let mockConfig: ConfigService;
  let rows: Map<string, any>;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    rows = new Map();

    mockConfig = {
      get: vi.fn((key: string) => {
        if (key === 'NODE_ENV') return 'production';
        return undefined;
      }),
    } as unknown as ConfigService;

    mockPrisma = {
      session: {
        create: vi.fn(async ({ data }: any) => {
          const row = {
            id: `row_${rows.size + 1}`,
            ...data,
            revokedAt: null,
            createdAt: new Date(),
            user: {
              id: data.userId,
              personId: `p_${data.userId}`,
              username: 'test_user',
              email: 'test@mafed.edu.et',
              mustChangePassword: false,
              person: { firstName: 'Test', lastName: 'User', primaryEmail: 'test@mafed.edu.et' },
              userRoles: [
                {
                  role: {
                    code: data.userId === 'u_103' ? ActorCode.ACT_01 : data.userId === 'u_104' ? ActorCode.ACT_12 : ActorCode.ACT_08,
                    name: 'Staff',
                    rolePermissions: [],
                  },
                },
              ],
            },
          };
          rows.set(data.tokenHash, row);
          return row;
        }),
        findUnique: vi.fn(async ({ where }: any) => rows.get(where.tokenHash) ?? null),
        update: vi.fn(async ({ where, data }: any) => {
          for (const row of rows.values()) {
            if (row.id === where.id) {
              Object.assign(row, data);
              return row;
            }
          }
          return null;
        }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const row of rows.values()) {
            const matchToken = !where.tokenHash || row.tokenHash === where.tokenHash;
            const matchUser = !where.userId || row.userId === where.userId;
            const matchUnrevoked = where.revokedAt === undefined || row.revokedAt === where.revokedAt;
            if (matchToken && matchUser && matchUnrevoked) {
              Object.assign(row, data);
              count++;
            }
          }
          return { count };
        }),
      },
    } as unknown as PrismaService;

    service = new SessionService(mockConfig, mockPrisma);
  });

  describe('Cookie Security Options (SC-09, SC-11)', () => {
    it('enforces HttpOnly, Secure in production, SameSite=Strict and signing', () => {
      const options = service.getCookieOptions();
      expect(options.httpOnly).toBe(true);
      expect(options.secure).toBe(true);
      expect(options.sameSite).toBe('strict');
      expect(options.signed).toBe(true);
      expect(options.maxAge).toBe(8 * 60 * 60 * 1000);
    });
  });

  describe('Session Lifecycle & Inactivity Timeout (SR-01)', () => {
    it('creates active persistent session storing hashed token in PostgreSQL', async () => {
      const session = await service.createSession({
        userId: 'u_101',
        personId: 'p_101',
        actorCode: ActorCode.ACT_08,
        roles: ['ACT-08'],
        permissions: ['teaching.attendance.record', 'exams.marks.submit'],
      });

      expect(session.id).toMatch(/^sess_[0-9a-f]{48}$/);
      expect(session.userId).toBe('u_101');
      expect(session.actorCode).toBe(ActorCode.ACT_08);
      expect(rows.has(session.id)).toBe(false); // Never stored unhashed
      expect(rows.size).toBe(1);
    });

    it('retrieves active session and touches lastActivityAt', async () => {
      const created = await service.createSession({
        userId: 'u_101',
        personId: 'p_101',
        actorCode: ActorCode.ACT_08,
        roles: ['ACT-08'],
        permissions: [],
      });

      const retrieved = await service.getSession(created.id);
      expect(retrieved.id).toBe(created.id);
      expect(retrieved.lastActivityAt.getTime()).toBeGreaterThanOrEqual(created.lastActivityAt.getTime());
    });

    it('enforces 30-minute idle inactivity timeout', async () => {
      const session = await service.createSession({
        userId: 'u_102',
        personId: 'p_102',
        actorCode: ActorCode.ACT_04,
        roles: ['ACT-04'],
        permissions: [],
      });

      const stored = Array.from(rows.values())[0];
      stored.lastActivityAt = new Date(Date.now() - 31 * 60 * 1000);

      await expect(service.getSession(session.id)).rejects.toThrow(SmisDomainError);
    });

    it('enforces 8-hour maximum session lifetime', async () => {
      const session = await service.createSession({
        userId: 'u_103',
        personId: 'p_103',
        actorCode: ActorCode.ACT_01,
        roles: ['ACT-01'],
        permissions: [],
      });

      const stored = Array.from(rows.values())[0];
      stored.createdAt = new Date(Date.now() - (8 * 60 + 1) * 60 * 1000);
      stored.expiresAt = new Date(Date.now() - 60 * 1000);

      await expect(service.getSession(session.id)).rejects.toThrow(SmisDomainError);
    });

    it('revokes single session on logout', async () => {
      const session = await service.createSession({
        userId: 'u_104',
        personId: 'p_104',
        actorCode: ActorCode.ACT_12,
        roles: ['ACT-12'],
        permissions: [],
      });

      await service.revokeSession(session.id);
      await expect(service.getSession(session.id)).rejects.toThrow(SmisDomainError);
    });

    it('revokes all active sessions for a user upon security event', async () => {
      await service.createSession({
        userId: 'u_shared',
        personId: 'p_shared',
        actorCode: ActorCode.ACT_08,
        roles: ['ACT-08'],
        permissions: [],
      });

      await service.createSession({
        userId: 'u_shared',
        personId: 'p_shared',
        actorCode: ActorCode.ACT_08,
        roles: ['ACT-08'],
        permissions: [],
      });

      const revokedCount = await service.revokeAllUserSessions('u_shared');
      expect(revokedCount).toBe(2);
    });

    it('hydrates active DepartmentHead and HeadOfGrade appointments onto ACT-08 Teacher sessions and routes to /teacher', async () => {
      (mockPrisma as any).appointment = {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'apt-dh-1',
            employeeId: 'emp-1',
            appointmentType: 'DepartmentHead',
            departmentId: 'dept-math',
            gradeId: null,
            sectionId: null,
            startDate: new Date(Date.now() - 86400000),
            endDate: new Date(Date.now() + 86400000),
            status: 'Active',
          },
        ]),
      };

      const created = await service.createSession({
        userId: 'u_teacher_apt',
        personId: 'p_teacher_apt',
        actorCode: ActorCode.ACT_08,
        roles: [ActorCode.ACT_08],
        permissions: ['teaching.attendance.record'],
      });

      const resolved = await service.getSession(created.id);
      expect(resolved.dashboardUrl).toBe('/teacher');
      expect(resolved.roles).toContain(ActorCode.ACT_09);
      expect(resolved.appointments).toHaveLength(1);
      expect(resolved.appointments?.[0]?.departmentId).toBe('dept-math');
    });
  });
});
