import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { AuthController } from '../../src/auth/auth.controller.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';

function createController(mustChangePassword: boolean) {
  const user = {
    id: 'student-account-id',
    passwordHash: 'temporary-password-hash',
    mustChangePassword,
  };
  const prisma = {
    userAccount: {
      findUnique: vi.fn().mockResolvedValue(user),
      update: vi.fn().mockResolvedValue(undefined),
    },
  };
  const passwordService = {
    verify: vi.fn().mockResolvedValue(true),
    validatePasswordPolicy: vi.fn(),
    hash: vi.fn().mockResolvedValue('new-password-hash'),
  };
  const sessionService = { revokeAllUserSessions: vi.fn() };
  const audit = { log: vi.fn() };

  const controller = new AuthController(
    passwordService as unknown as PasswordService,
    sessionService as unknown as SessionService,
    {} as never,
    {} as never,
    prisma as unknown as PrismaService,
    audit as unknown as AuditLogService,
  );

  return { controller, prisma, sessionService };
}

describe('AuthController student first-login activation', () => {
  it('marks the student activated after the mandatory temporary-password change', async () => {
    const { controller, prisma } = createController(true);

    await controller.changePassword(
      { id: 'session-id', userId: 'student-account-id', actorCode: ActorCode.ACT_11 } as never,
      {
        currentPassword: 'TemporaryPassword123!',
        newPassword: 'NewStudentPassword456!',
        confirmPassword: 'NewStudentPassword456!',
      } as never,
      { ip: '127.0.0.1', headers: {} } as never,
    );

    expect(prisma.userAccount.update).toHaveBeenCalledWith({
      where: { id: 'student-account-id' },
      data: {
        passwordHash: 'new-password-hash',
        mustChangePassword: false,
        activatedAt: expect.any(Date),
      },
    });
  });

  it('does not replace the original activation timestamp on a voluntary password change', async () => {
    const { controller, prisma } = createController(false);

    await controller.changePassword(
      { id: 'session-id', userId: 'student-account-id', actorCode: ActorCode.ACT_11 } as never,
      {
        currentPassword: 'CurrentPassword123!',
        newPassword: 'UpdatedPassword456!',
        confirmPassword: 'UpdatedPassword456!',
      } as never,
      { ip: '127.0.0.1', headers: {} } as never,
    );

    expect(prisma.userAccount.update).toHaveBeenCalledWith({
      where: { id: 'student-account-id' },
      data: {
        passwordHash: 'new-password-hash',
        mustChangePassword: false,
      },
    });
  });
});
