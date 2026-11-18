import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ChildContextGuard } from '../../src/parents/guards/child-context.guard.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('ChildContextGuard (SC-07, SC-08, TC-019, TC-085)', () => {
  let guard: ChildContextGuard;
  let mockPrisma: PrismaService;

  beforeEach(() => {
    mockPrisma = {
      guardian: { findUnique: vi.fn() },
      parentStudentLink: { findUnique: vi.fn() },
    } as unknown as PrismaService;

    guard = new ChildContextGuard(mockPrisma);
  });

  const createMockContext = (session: any, headers: any = {}, params: any = {}, query: any = {}) => {
    const request: any = {
      userSession: session,
      headers,
      params,
      query,
    };
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      request,
    };
  };

  it('allows staff actors (e.g. Director ACT-02, Registrar ACT-03) without parent child context', async () => {
    const ctx = createMockContext({ actorCode: ActorCode.ACT_02 });
    const canActivate = await guard.canActivate(ctx as any);
    expect(canActivate).toBe(true);
  });

  it('throws validation error if parent does not provide student identifier', async () => {
    const ctx = createMockContext({ actorCode: ActorCode.ACT_10, personId: 'p_1' });
    await expect(guard.canActivate(ctx as any)).rejects.toThrow(SmisDomainError);
  });

  it('throws Uniform 404 if guardian entity does not exist (SC-08, TC-085)', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue(null);

    const ctx = createMockContext(
      { actorCode: ActorCode.ACT_10, personId: 'p_1' },
      { 'x-child-student-id': 'stud_123' },
    );

    await expect(guard.canActivate(ctx as any)).rejects.toMatchObject({
      code: 'ERR-04',
      httpStatus: 404,
    });
  });

  it('throws Uniform 404 if parent is not linked to target child (SC-08, TC-085)', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue({ id: 'guard_1' } as never);
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue(null);

    const ctx = createMockContext(
      { actorCode: ActorCode.ACT_10, personId: 'p_1' },
      { 'x-child-student-id': 'stud_unlinked' },
    );

    await expect(guard.canActivate(ctx as any)).rejects.toMatchObject({
      code: 'ERR-04',
      httpStatus: 404,
    });
  });

  it('throws Uniform 404 if link exists but is in Pending or Revoked status (SC-08, TC-085)', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue({ id: 'guard_1' } as never);
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_pending',
      verificationStatus: 'Pending', // Not verified!
    } as never);

    const ctx = createMockContext(
      { actorCode: ActorCode.ACT_10, personId: 'p_1' },
      { 'x-child-student-id': 'stud_1' },
    );

    await expect(guard.canActivate(ctx as any)).rejects.toMatchObject({
      code: 'ERR-04',
      httpStatus: 404,
    });
  });

  it('allows access and attaches childContext when link is Verified (TC-019)', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue({ id: 'guard_1' } as never);
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_verified',
      guardianId: 'guard_1',
      studentId: 'stud_verified',
      verificationStatus: 'Verified',
      academicAccess: true,
      financialAccess: true,
      notificationAccess: true,
    } as never);

    const { switchToHttp, request } = createMockContext(
      { actorCode: ActorCode.ACT_10, personId: 'p_1' },
      { 'x-child-student-id': 'stud_verified' },
    );

    const canActivate = await guard.canActivate({ switchToHttp } as any);
    expect(canActivate).toBe(true);
    expect(request.childContext).toEqual({
      studentId: 'stud_verified',
      guardianId: 'guard_1',
      academicAccess: true,
      financialAccess: true,
      notificationAccess: true,
    });
  });
});
