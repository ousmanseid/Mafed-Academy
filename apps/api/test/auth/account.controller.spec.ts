import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AccountController } from '../../src/auth/account.controller.js';
import { AccountService } from '../../src/auth/account.service.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('AccountController User Activation & Reset (UC-01, UC-02, SR-09, WF-10)', () => {
  let controller: AccountController;
  let mockAccountService: AccountService;
  let mockPasswordService: PasswordService;
  let mockSessionService: SessionService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockAccountService = new AccountService();

    mockPasswordService = {
      validatePasswordPolicy: vi.fn(),
      hash: vi.fn().mockResolvedValue('argon2id_new_hash_string'),
    } as unknown as PasswordService;

    mockSessionService = {
      revokeAllUserSessions: vi.fn().mockResolvedValue(2),
    } as unknown as SessionService;

    mockPrisma = {
      activationToken: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      userAccount: {
        update: vi.fn(),
      },
      $transaction: vi.fn(async (ops) => Promise.all(ops)),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    controller = new AccountController(
      mockAccountService,
      mockPasswordService,
      mockSessionService,
      mockPrisma,
      mockAudit,
    );
  });

  const validSecret = 'Secure#2026Password!';

  it('activates account with valid token, hashes password, and updates status to Active (WF-10)', async () => {
    vi.spyOn(mockPrisma.activationToken, 'findUnique').mockResolvedValue({
      id: 'token_rec_1',
      tokenHash: mockAccountService.hashToken('valid_activation_token_12345'),
      expiresAt: new Date(Date.now() + 100000),
      userAccount: {
        id: 'user_invited_1',
        status: 'Invited',
        personId: 'p_101',
        actorCode: ActorCode.ACT_08,
      },
    } as never);

    const result = await controller.activate({
      token: 'valid_activation_token_12345',
      password: validSecret,
      confirmPassword: validSecret,
    });

    expect(result.success).toBe(true);
    expect(mockPasswordService.hash).toHaveBeenCalledWith(validSecret);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'UserAccount', action: 'ACCOUNT_ACTIVATED' }),
    );
  });

  it('resets password and revokes all active sessions for the user (SR-01)', async () => {
    vi.spyOn(mockPrisma.activationToken, 'findUnique').mockResolvedValue({
      id: 'token_rec_2',
      tokenHash: mockAccountService.hashToken('valid_recovery_token_12345'),
      expiresAt: new Date(Date.now() + 100000),
      userAccount: {
        id: 'user_reset_1',
        status: 'Active',
        personId: 'p_102',
        actorCode: ActorCode.ACT_03,
      },
    } as never);

    const result = await controller.resetPassword({
      token: 'valid_recovery_token_12345',
      newPassword: validSecret,
      confirmPassword: validSecret,
    });

    expect(result.success).toBe(true);
    expect(mockSessionService.revokeAllUserSessions).toHaveBeenCalledWith('user_reset_1', 'PasswordReset');
  });

  it('rejects activation submission if passwords do not match', async () => {
    try {
      await controller.activate({
        token: 'token_12345678901234',
        password: validSecret,
        confirmPassword: 'MismatchPassword#2026',
      });
      expect.fail('Expected validation error');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
    }
  });
});
