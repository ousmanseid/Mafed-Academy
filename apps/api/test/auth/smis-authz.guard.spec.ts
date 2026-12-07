import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ActorCode, ApiErrorCode, SmisDomainError } from '@mafed/shared';
import { SmisAuthzGuard, SESSION_COOKIE_NAME } from '../../src/auth/guards/smis-authz.guard.js';
import { SessionService, type SmisSession } from '../../src/auth/session.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import {
  IS_PUBLIC_KEY,
  REQUIRED_ACTORS_KEY,
  REQUIRED_PERMISSIONS_KEY,
  REQUIRE_ACTIVE_APPOINTMENT_KEY,
} from '../../src/auth/decorators/auth.decorators.js';

describe('SmisAuthzGuard 5-Layer Security Engine (SC-04..SC-08, BR-030, IC-04, IC-11)', () => {
  let guard: SmisAuthzGuard;
  let reflector: Reflector;
  let sessionService: SessionService;
  let prisma: PrismaService;

  beforeEach(() => {
    reflector = new Reflector();
    sessionService = {
      getSession: vi.fn(),
    } as unknown as SessionService;

    prisma = {
      userAccount: { findUnique: vi.fn() },
      appointment: { findFirst: vi.fn() },
      parentStudentLink: { findFirst: vi.fn() },
      student: { findUnique: vi.fn() },
    } as unknown as PrismaService;

    guard = new SmisAuthzGuard(reflector, sessionService, prisma);
  });

  const createMockContext = (options?: {
    cookies?: Record<string, string>;
    headers?: Record<string, string>;
    params?: Record<string, string>;
    originalUrl?: string;
  }): ExecutionContext => {
    const request = {
      originalUrl: options?.originalUrl,
      cookies: options?.cookies || {},
      signedCookies: {},
      headers: options?.headers || {},
      params: options?.params || {},
      query: {},
    };

    return {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({}),
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    } as unknown as ExecutionContext;
  };

  it('allows public route immediately without authentication check', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => key === IS_PUBLIC_KEY);
    const ctx = createMockContext();

    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  describe('Layer 1: Authentication & Session Verification (SC-04)', () => {
    it('throws 401 ERR_02 when session credentials are missing', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const ctx = createMockContext();

      await expect(guard.canActivate(ctx)).rejects.toThrow(SmisDomainError);
    });
  });

  describe('Layer 2: User Account Lifecycle Status (SC-05, WF-10)', () => {
    it('throws 403 when user account is not Active', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const ctx = createMockContext({
        cookies: { [SESSION_COOKIE_NAME]: 'sess_123' },
      });

      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_123',
        userId: 'u_1',
        personId: 'p_1',
        actorCode: ActorCode.ACT_08,
        roles: ['Teacher'],
        permissions: [],
      } as unknown as SmisSession);

      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({
        id: 'u_1',
        status: 'Suspended',
      } as never);

      await expect(guard.canActivate(ctx)).rejects.toThrow(SmisDomainError);
    });

    it('requires temporary-password rotation before allowing student resource access', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const ctx = createMockContext({
        cookies: { [SESSION_COOKIE_NAME]: 'sess_student' },
      });
      const request = ctx.switchToHttp().getRequest() as { originalUrl?: string };
      request.originalUrl = '/api/v1/students/profile';

      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_student',
        userId: 'u_student',
        personId: 'p_student',
        actorCode: ActorCode.ACT_11,
        roles: ['Student'],
        permissions: [],
      } as unknown as SmisSession);
      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({
        id: 'u_student',
        status: 'Active',
        mustChangePassword: true,
      } as never);

      await expect(guard.canActivate(ctx)).rejects.toMatchObject({
        subCode: 'PASSWORD_CHANGE_REQUIRED',
      });
    });

    it('allows the mandatory password-change endpoint for a temporary-password account', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
      const ctx = createMockContext({
        cookies: { [SESSION_COOKIE_NAME]: 'sess_student' },
      });
      const request = ctx.switchToHttp().getRequest() as { originalUrl?: string };
      request.originalUrl = '/api/v1/auth/change-password';

      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_student',
        userId: 'u_student',
        personId: 'p_student',
        actorCode: ActorCode.ACT_11,
        roles: ['Student'],
        permissions: [],
      } as unknown as SmisSession);
      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({
        id: 'u_student',
        status: 'Active',
        mustChangePassword: true,
      } as never);

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    });
  });

  describe('Layer 3: Actor Role & Super Admin Technical Boundary (SC-06, BR-030)', () => {
    it('strictly prohibits Super Admin from academic mark approval (BR-030)', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
        if (key === REQUIRED_PERMISSIONS_KEY) return ['mark:approve'];
        return undefined;
      });

      const ctx = createMockContext({
        cookies: { [SESSION_COOKIE_NAME]: 'sess_superadmin' },
      });

      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_superadmin',
        userId: 'u_admin',
        personId: 'p_admin',
        actorCode: ActorCode.ACT_01, // Super Admin
        roles: ['Super Admin'],
        permissions: ['system:configure', 'audit:view'],
      } as unknown as SmisSession);

      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({
        id: 'u_admin',
        status: 'Active',
      } as never);

      try {
        await guard.canActivate(ctx);
        expect.fail('Expected separation of duties violation');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).subCode).toBe('SUPER_ADMIN_TECHNICAL_BOUNDARY_VIOLATION');
      }
    });
  });

  describe('Layer 4: Temporal Leadership Appointment Gating (IC-11, TC-026)', () => {
    it('blocks request when temporal appointment has expired or is inactive', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
        if (key === REQUIRE_ACTIVE_APPOINTMENT_KEY) return 'Department Head';
        return undefined;
      });

      const ctx = createMockContext({
        cookies: { [SESSION_COOKIE_NAME]: 'sess_teacher' },
      });

      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_teacher',
        userId: 'u_teacher',
        personId: 'p_teacher',
        actorCode: ActorCode.ACT_06,
        roles: ['Department Head'],
        permissions: [],
      } as unknown as SmisSession);

      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({
        id: 'u_teacher',
        status: 'Active',
      } as never);

      // No active appointment returned
      vi.spyOn(prisma.appointment, 'findFirst').mockResolvedValue(null);

      try {
        await guard.canActivate(ctx);
        expect.fail('Expected appointment failure');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        expect((err as SmisDomainError).subCode).toBe('APPOINTMENT_EXPIRED_OR_INACTIVE');
      }
    });

    it('allows ACT-08 Teacher with active DepartmentHead appointment through @RequireActor(ACT_09) + @RequireAppointment', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
        if (key === REQUIRED_ACTORS_KEY) return [ActorCode.ACT_09];
        if (key === REQUIRE_ACTIVE_APPOINTMENT_KEY) return 'DepartmentHead';
        return undefined;
      });

      const ctx = createMockContext({
        cookies: { [SESSION_COOKIE_NAME]: 'sess_teacher_dh' },
      });

      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_teacher_dh',
        userId: 'u_teacher_1',
        personId: 'p_teacher_1',
        actorCode: ActorCode.ACT_08,
        roles: [ActorCode.ACT_08, ActorCode.ACT_09],
        permissions: ['exams.marks.approve_subject'],
      } as unknown as SmisSession);

      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({
        id: 'u_teacher_1',
        status: 'Active',
        mustChangePassword: false,
      } as never);

      vi.spyOn(prisma.appointment, 'findFirst').mockResolvedValue({
        id: 'apt_1',
        employeeId: 'emp_1',
        appointmentType: 'DepartmentHead',
        departmentId: 'dept_sci',
        status: 'Active',
      } as never);

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      expect((ctx.switchToHttp().getRequest() as any).activeAppointment).toMatchObject({
        id: 'apt_1',
        departmentId: 'dept_sci',
      });
    });
  });

  describe('Layer 5: Scoped Entity Ownership & Uniform 404 (SC-08, TC-085)', () => {
    it('finance routes require the parent link to carry financial access (IC-04)', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_parent',
        userId: 'u_parent',
        personId: 'p_parent',
        actorCode: ActorCode.ACT_12,
        roles: ['Parent'],
        permissions: [],
      } as unknown as SmisSession);
      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({ id: 'u_parent', status: 'Active' } as never);
      const findFirst = vi.spyOn(prisma.parentStudentLink, 'findFirst').mockResolvedValue({ id: 'link' } as never);

      await guard.canActivate(
        createMockContext({
          cookies: { [SESSION_COOKIE_NAME]: 'sess_parent' },
          params: { studentId: 's1' },
          originalUrl: '/api/v1/finance/obligations/student/s1',
        }),
      );
      expect((findFirst.mock.calls.at(-1)![0] as any).where.financialAccess).toBe(true);

      await guard.canActivate(
        createMockContext({
          cookies: { [SESSION_COOKIE_NAME]: 'sess_parent' },
          params: { studentId: 's1' },
          originalUrl: '/api/v1/governance/disciplinary-cases/student/s1',
        }),
      );
      expect((findFirst.mock.calls.at(-1)![0] as any).where.financialAccess).toBeUndefined();
    });

    it('throws uniform 404 when Parent attempts to view unlinked student record', async () => {
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);

      const ctx = createMockContext({
        cookies: { [SESSION_COOKIE_NAME]: 'sess_parent' },
        params: { studentId: 'student_target_999' },
      });

      vi.spyOn(sessionService, 'getSession').mockResolvedValue({
        id: 'sess_parent',
        userId: 'u_parent',
        personId: 'p_parent',
        actorCode: ActorCode.ACT_12, // Parent
        roles: ['Parent'],
        permissions: [],
      } as unknown as SmisSession);

      vi.spyOn(prisma.userAccount, 'findUnique').mockResolvedValue({
        id: 'u_parent',
        status: 'Active',
      } as never);

      // Unlinked (no verified parent_student_link)
      vi.spyOn(prisma.parentStudentLink, 'findFirst').mockResolvedValue(null);

      try {
        await guard.canActivate(ctx);
        expect.fail('Expected uniform 404');
      } catch (err) {
        expect(err).toBeInstanceOf(SmisDomainError);
        // Uniform 404 (SC-08)
        expect((err as SmisDomainError).code).toBe(ApiErrorCode.ERR_04);
        expect((err as SmisDomainError).httpStatus).toBe(404);
        expect((err as SmisDomainError).message).toBe('The requested resource was not found.');
      }
    });
  });
});
