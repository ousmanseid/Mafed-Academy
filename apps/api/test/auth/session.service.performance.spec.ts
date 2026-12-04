import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { ActorCode } from '@mafed/shared';
import { SessionService } from '../../src/auth/session.service.js';
import type { PrismaService } from '../../src/database/prisma.service.js';

/**
 * Performance-sensitive session resolution: dashboards fire many parallel requests per page.
 */
describe('SessionService resolution performance & cache safety', () => {
  let rows: Map<string, any>;
  let prisma: any;
  let service: SessionService;

  beforeEach(() => {
    rows = new Map();
    prisma = {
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
              username: 'u',
              email: 'u@example.org',
              mustChangePassword: false,
              person: { firstName: 'U', lastName: 'Ser' },
              userRoles: [{ role: { code: ActorCode.ACT_08, name: 'Teacher', rolePermissions: [] } }],
            },
          };
          rows.set(data.tokenHash, row);
          return row;
        }),
        findUnique: vi.fn(async ({ where }: any) => {
          await new Promise((r) => setTimeout(r, 5));
          return rows.get(where.tokenHash) ?? null;
        }),
        update: vi.fn(async ({ where, data }: any) => {
          for (const row of rows.values()) if (row.id === where.id) Object.assign(row, data);
          return null;
        }),
        updateMany: vi.fn(async ({ where, data }: any) => {
          let count = 0;
          for (const row of rows.values()) {
            if ((!where.tokenHash || row.tokenHash === where.tokenHash) && (!where.userId || row.userId === where.userId)) {
              Object.assign(row, data);
              count++;
            }
          }
          return { count };
        }),
      },
      appointment: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    };
    service = new SessionService(
      { get: vi.fn().mockReturnValue('test') } as unknown as ConfigService,
      prisma as PrismaService,
    );
  });

  async function newSession(userId = 'u1') {
    return service.createSession({
      userId,
      personId: `p_${userId}`,
      actorCode: ActorCode.ACT_08,
      roles: [ActorCode.ACT_08],
      permissions: [],
    });
  }

  it('collapses concurrent resolutions of one token into a single database lookup', async () => {
    const s = await newSession();
    const results = await Promise.all(Array.from({ length: 12 }, () => service.getSession(s.id)));
    expect(results.every((r) => r.userId === 'u1')).toBe(true);
    expect(prisma.session.findUnique).toHaveBeenCalledTimes(1);
    // Single appointments query replaces the previous findMany + count pair.
    expect(prisma.appointment.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.appointment.count).not.toHaveBeenCalled();
  });

  it('does not write lastActivityAt on every request (throttled to once per minute)', async () => {
    const s = await newSession();
    await service.getSession(s.id);
    expect(prisma.session.update).not.toHaveBeenCalled();

    const row = Array.from(rows.values())[0];
    row.lastActivityAt = new Date(Date.now() - 2 * 60 * 1000);
    service.invalidateUserSessionCache('u1');
    await service.getSession(s.id);
    expect(prisma.session.update).toHaveBeenCalledTimes(1);
  });

  it('never serves a cached session after logout', async () => {
    const s = await newSession();
    await service.getSession(s.id);
    await service.revokeSession(s.id);
    await expect(service.getSession(s.id)).rejects.toThrow();
  });

  it('never serves cached sessions after revoking all user sessions', async () => {
    const a = await newSession('u2');
    await service.getSession(a.id);
    await service.revokeAllUserSessions('u2', 'SecurityEvent');
    await expect(service.getSession(a.id)).rejects.toThrow();
  });

  it('does not cache a resolution that was in flight when the session was revoked', async () => {
    const s = await newSession('u3');
    const inFlight = service.getSession(s.id); // resolution starts (DB lookup pending)
    await service.revokeSession(s.id); // logout lands while the lookup is in flight
    await inFlight.catch(() => undefined);
    await expect(service.getSession(s.id)).rejects.toThrow();
  });

  it('returns independent copies so request handlers cannot mutate the shared cache', async () => {
    const s = await newSession();
    const first = await service.getSession(s.id);
    (first as any).actorCode = 'TAMPERED';
    const second = await service.getSession(s.id);
    expect(second.actorCode).toBe(ActorCode.ACT_08);
  });
});
