import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { AccountService, AccountStatus } from '../../src/auth/account.service.js';
import { PasswordService } from '../../src/auth/password.service.js';
import { AccountController } from '../../src/auth/account.controller.js';
import { SessionService } from '../../src/auth/session.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';
import { requireLocalTestDatabase } from '../support/local-test-database.js';

// Writes to a real database: refuse anything but an explicitly configured local test database,
// before any setup or cleanup runs (never DATABASE_URL / .env, which point at production).
const TEST_DATABASE_URL = requireLocalTestDatabase();

describe('Real PostgreSQL Actor Activation Lifecycle E2E Suite', () => {
  let prisma: PrismaService;
  let accountService: AccountService;
  let passwordService: PasswordService;
  let sessionService: SessionService;
  let auditService: AuditLogService;
  let accountController: AccountController;

  const createdUserIds: string[] = [];
  const createdPersonIds: string[] = [];

  beforeAll(async () => {
    const mockConfig = {
      get: (key: string) =>
        key === 'NODE_ENV' ? 'test' : key === 'DATABASE_URL' ? TEST_DATABASE_URL : undefined,
    } as any;
    prisma = new PrismaService(mockConfig);
    await prisma.withRetry(() => prisma.$connect(), 3);
    accountService = new AccountService();
    passwordService = new PasswordService();
    sessionService = new SessionService({ get: () => undefined } as any, prisma);
    auditService = new AuditLogService(prisma);
    accountController = new AccountController(
      accountService,
      passwordService,
      sessionService,
      prisma,
      auditService,
    );
  }, 30000);

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await prisma.session.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { targetId: userId } }).catch(() => {});
      await prisma.activationToken.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.userRole.deleteMany({ where: { userId } }).catch(() => {});
      await prisma.userAccount.delete({ where: { id: userId } }).catch(() => {});
    }
    for (const personId of createdPersonIds) {
      await prisma.person.delete({ where: { id: personId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('completes the entire real actor activation lifecycle against PostgreSQL', async () => {
    const teacherRole = await prisma.role.findFirst({ where: { code: 'ACT-08' } });
    expect(teacherRole).toBeDefined();

    const testTag = 'e2e_' + Date.now().toString(36);
    const testEmail = `${testTag}@mafed-test.edu.et`;
    const testUsername = `test.teacher.${testTag}`;

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // 1. Create real Person and UserAccount with PendingActivation
    const person = await prisma.person.create({
      data: {
        firstName: 'TestTeacher',
        middleName: '',
        lastName: 'E2E',
        gender: 'FEMALE',
        primaryEmail: testEmail,
        primaryPhone: '+251911000111',
      },
    });
    createdPersonIds.push(person.id);

    const user = await prisma.userAccount.create({
      data: {
        personId: person.id,
        username: testUsername,
        email: testEmail,
        passwordHash: '$pending_activation$sentinel',
        status: 'PendingActivation',
        mustChangePassword: true,
        isProtected: false,
        department: 'Science',
      },
    });
    createdUserIds.push(user.id);

    await prisma.userRole.create({
      data: {
        userId: user.id,
        roleId: teacherRole!.id,
      },
    });

    const tokenRec = await prisma.activationToken.create({
      data: {
        userId: user.id,
        purpose: 'Activation',
        tokenHash,
        channel: 'Email',
        expiresAt,
      },
    });

    // 2. Inspect Token before activation
    const inspectResult = await accountController.inspectToken(rawToken);
    expect(inspectResult.valid).toBe(true);
    expect(inspectResult.username).toBe(testUsername);
    expect(inspectResult.actorCode).toBe('ACT-08');

    // 3. Attempt activation with weak password (< 12 chars) -> MUST REJECT
    await expect(
      accountController.activate({
        token: rawToken,
        password: 'Weak1!',
        confirmPassword: 'Weak1!',
      }),
    ).rejects.toThrow();

    // 4. Submit genuine activation with valid password
    const newPassword = 'TeacherPass2026!Strong';
    const activationResult = await accountController.activate({
      token: rawToken,
      password: newPassword,
      confirmPassword: newPassword,
    });
    expect(activationResult.success).toBe(true);
    expect(activationResult.message).toContain('Account successfully activated');

    // 5. Verify PostgreSQL database state
    const dbUser = await prisma.userAccount.findUnique({ where: { id: user.id } });
    expect(dbUser).toBeDefined();
    expect(dbUser!.status).toBe('Active');
    expect(dbUser!.mustChangePassword).toBe(false);
    expect(dbUser!.passwordHash.startsWith('$argon2id$')).toBe(true);

    const dbToken = await prisma.activationToken.findUnique({ where: { id: tokenRec.id } });
    expect(dbToken!.consumedAt).not.toBeNull();

    // 6. Verify password verification works with Argon2id
    const isPasswordValid = await passwordService.verify(newPassword, dbUser!.passwordHash);
    expect(isPasswordValid).toBe(true);

    const isWrongPasswordValid = await passwordService.verify('WrongPassword123!', dbUser!.passwordHash);
    expect(isWrongPasswordValid).toBe(false);

    // 7. Verify audit log entry
    const auditEntries = await prisma.auditLog.findMany({
      where: { targetId: user.id, action: 'ACCOUNT_ACTIVATED' },
    });
    expect(auditEntries.length).toBeGreaterThan(0);

    // 8. Re-attempt activation with now-consumed token -> MUST THROW TOKEN_ALREADY_USED
    try {
      await accountController.activate({
        token: rawToken,
        password: newPassword,
        confirmPassword: newPassword,
      });
      expect.fail('Expected second activation to be rejected');
    } catch (err) {
      expect(err).toBeInstanceOf(SmisDomainError);
      expect((err as SmisDomainError).subCode).toBe('TOKEN_ALREADY_USED');
    }

    // 9. Inspect consumed token -> valid must be false
    const inspectConsumed = await accountController.inspectToken(rawToken);
    expect(inspectConsumed.valid).toBe(false);
    expect(inspectConsumed.reason).toContain('already been consumed');
  });
});
