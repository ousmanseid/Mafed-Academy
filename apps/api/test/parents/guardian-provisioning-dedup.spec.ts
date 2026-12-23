import { describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { GuardianManagementService } from '../../src/parents/guardian-management.service.js';

/**
 * Guardian accounts from admission (Part 14): one guardian per person (matched by email or by the same phone in any
 * stored spelling), linked to many students; a new guardian gets their own activation invitation (no password).
 */
function harness(options: { existingGuardian?: any; existingLink?: any; personWithEmail?: any } = {}) {
  const student = {
    id: 'student-2',
    studentCode: 'MAFED/2026/0002',
    person: { primaryEmail: 'kid2@example.com' },
  };
  const tx = {
    parentStudentLink: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      create: vi.fn().mockImplementation(async ({ data }: any) => ({ id: 'link-new', ...data })),
      update: vi.fn(),
    },
    student: { update: vi.fn() },
    person: { create: vi.fn().mockResolvedValue({ id: 'guardian-person-new' }) },
    guardian: { create: vi.fn().mockResolvedValue({ id: 'guardian-new' }) },
    userAccount: {
      create: vi.fn().mockResolvedValue({
        id: 'acct-new',
        username: 'almaz.tadesse',
        email: 'almaz@example.com',
        status: 'PendingActivation',
      }),
    },
    userRole: { create: vi.fn() },
  };
  const prisma = {
    student: { findUnique: vi.fn().mockResolvedValue(student) },
    role: { findUnique: vi.fn().mockResolvedValue({ id: 'role-guardian' }) },
    guardian: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) =>
        where.id === 'guardian-new'
          ? { id: 'guardian-new', personId: 'guardian-person-new', person: { firstName: 'Almaz', lastName: 'Tadesse', primaryEmail: 'almaz@example.com', primaryPhone: '+251911000222', userAccount: null } }
          : options.existingGuardian ?? null,
      ),
      findFirst: vi.fn().mockResolvedValue(options.existingGuardian ?? null),
      update: vi.fn(),
    },
    person: { findFirst: vi.fn().mockResolvedValue(options.personWithEmail ?? null) },
    userAccount: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
    userRole: { findFirst: vi.fn().mockResolvedValue({ id: 'ur', revokedAt: null }), create: vi.fn(), update: vi.fn() },
    parentStudentLink: { findUnique: vi.fn().mockResolvedValue(options.existingLink ?? null) },
    activationToken: { create: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 0 }), findFirst: vi.fn().mockResolvedValue(null) },
    $transaction: vi.fn(async (cb: any) => cb(tx)),
  };
  const mailer = {
    sendActivationInvite: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }),
    sendMail: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }),
    sendGuardianNotice: vi.fn().mockResolvedValue({ sent: true, status: 'SENT' }),
  };
  const accountService = {
    generateSecureToken: vi.fn().mockReturnValue({ rawToken: 'raw', tokenHash: 'hash', expiresAt: new Date(Date.now() + 1000) }),
  };
  const service = new GuardianManagementService(
    prisma as never,
    { log: vi.fn() } as never,
    accountService as never,
    mailer as never,
    { emit: vi.fn() } as never,
  );
  return { service, prisma, tx, mailer };
}

const caller = { userId: 'registrar-1', actorCode: ActorCode.ACT_04 };
const input = {
  studentId: 'student-2',
  fullName: 'Almaz Tadesse',
  email: 'Almaz@Example.com',
  phone: '0911 000 222',
  relationshipType: 'MOTHER',
  legalDocumentFileId: 'id-doc-1',
  isPrimary: true,
};

describe('guardian provisioning from admission', () => {
  it('matches an existing guardian by email or by the same phone in any spelling, and links instead of duplicating', async () => {
    const existingGuardian = {
      id: 'guardian-1',
      personId: 'gp-1',
      nationalId: null,
      address: null,
      occupation: null,
      idDocumentFileId: null,
      person: {
        firstName: 'Almaz',
        lastName: 'Tadesse',
        primaryEmail: 'almaz@example.com',
        primaryPhone: '0911000222',
        userAccount: { id: 'acct-1', username: 'almaz.tadesse', email: 'almaz@example.com', status: 'Active' },
      },
    };
    const { service, prisma, tx, mailer } = harness({ existingGuardian });

    const res = await service.provisionOrLinkGuardianForStudent(input, caller);

    const where = prisma.guardian.findFirst.mock.calls[0]![0].where;
    expect(where.OR).toEqual(
      expect.arrayContaining([
        { person: { primaryPhone: { in: ['+251911000222', '251911000222', '0911000222', '911000222'] } } },
      ]),
    );
    expect(res.reusedExistingGuardian).toBe(true);
    expect(tx.person.create).not.toHaveBeenCalled();
    expect(tx.guardian.create).not.toHaveBeenCalled();
    expect(tx.parentStudentLink.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ guardianId: 'guardian-1', studentId: 'student-2', legalDocumentFileId: 'id-doc-1' }),
    });
    // The ID document from the application is kept on the guardian record.
    expect(prisma.guardian.update).toHaveBeenCalledWith({ where: { id: 'guardian-1' }, data: { idDocumentFileId: 'id-doc-1' } });
    // Already-active guardian: a link notice, no new invitation.
    expect(mailer.sendActivationInvite).not.toHaveBeenCalled();
    // An already active guardian gets the branded "student linked" notice, not a second account or invitation.
    expect(mailer.sendGuardianNotice).toHaveBeenCalled();
  });

  it('creates a new guardian with a normalized phone and sends their own activation invitation (no password)', async () => {
    const { service, tx, mailer, prisma } = harness();

    const res = await service.provisionOrLinkGuardianForStudent({ ...input, guardianManagesStudentAccount: false }, caller);

    expect(tx.person.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ primaryPhone: '+251911000222', primaryEmail: 'almaz@example.com' }),
    });
    expect(tx.guardian.create).toHaveBeenCalledWith({ data: expect.objectContaining({ idDocumentFileId: 'id-doc-1' }) });
    expect(tx.userAccount.create).toHaveBeenCalledWith({ data: expect.objectContaining({ status: 'PendingActivation' }) });
    expect(prisma.activationToken.create).toHaveBeenCalled();
    expect(mailer.sendActivationInvite).toHaveBeenCalledWith(
      expect.objectContaining({ toEmail: 'almaz@example.com', activationToken: 'raw', purpose: 'Activation' }),
    );
    expect(JSON.stringify(mailer.sendActivationInvite.mock.calls[0]![0])).not.toMatch(/password/i);
    // Self mode: the student keeps managing their own account.
    expect(tx.student.update).not.toHaveBeenCalled();
    expect(res.reusedExistingGuardian).toBe(false);
  });

  it('rejects an invalid guardian phone', async () => {
    const { service } = harness();
    await expect(service.provisionOrLinkGuardianForStudent({ ...input, phone: '12345' }, caller)).rejects.toThrow(
      /Guardian phone/,
    );
  });

  it('refuses to attach Parent/Guardian role onto the official school or Super Admin email', async () => {
    const { service } = harness();
    await expect(
      service.provisionOrLinkGuardianForStudent({ ...input, email: 'mafedacademyteam@gmail.com' }, caller),
    ).rejects.toThrow(/official school address/i);

    const { service: svcSuper } = harness({
      personWithEmail: {
        id: 'p-sa',
        student: null,
        guardian: null,
        userAccount: {
          id: 'u-sa',
          username: 'superadmin',
          email: 'admin@example.org',
          userRoles: [{ revokedAt: null, role: { code: ActorCode.ACT_01 } }],
        },
      },
    });
    await expect(
      svcSuper.provisionOrLinkGuardianForStudent({ ...input, email: 'admin@example.org' }, caller),
    ).rejects.toThrow(/Super Admin/i);
  });
});
