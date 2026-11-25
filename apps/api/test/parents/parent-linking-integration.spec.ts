import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GuardianProfileService } from '../../src/parents/guardian-profile.service.js';
import { ParentStudentLinkService } from '../../src/parents/parent-student-link.service.js';
import { PrimaryContactService } from '../../src/parents/primary-contact.service.js';
import { ChildContextGuard } from '../../src/parents/guards/child-context.guard.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { ActorCode, OutboxEventType, SmisDomainError } from '@mafed/shared';

describe('Parent Linking Integration Suite (WF-08, IC-03, IC-04, TC-018, TC-019, TC-085)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let outbox: OutboxService;

  let profileService: GuardianProfileService;
  let linkService: ParentStudentLinkService;
  let primaryContactService: PrimaryContactService;
  let guard: ChildContextGuard;

  beforeEach(() => {
    prisma = {
      guardian: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      person: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
      },
      parentStudentLink: {
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const tx = {
          guardian: { update: vi.fn() },
          person: { update: vi.fn() },
          parentStudentLink: {
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              ...args.data,
            })),
          },
        };
        return await cb(tx);
      }),
    } as unknown as PrismaService;

    audit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    outbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    profileService = new GuardianProfileService(prisma, audit);
    linkService = new ParentStudentLinkService(prisma, audit, outbox);
    primaryContactService = new PrimaryContactService(prisma, audit);
    guard = new ChildContextGuard(prisma);
  });

  const createMockContext = (session: any, headers: any = {}) => {
    const request: any = {
      userSession: session,
      headers,
    };
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      request,
    };
  };

  it('End-to-End Parent Flow: Link Request -> Guard 404 -> Verification -> Switcher -> Revocation', async () => {
    // 1. Guardian profile management
    vi.spyOn(prisma.guardian, 'findUnique').mockResolvedValue({
      id: 'guard_1',
      personId: 'p_parent_1',
      preferredChannel: 'SMS',
      occupation: 'Architect',
      person: { firstName: 'Meseret', lastName: 'Hailu', primaryPhone: '+251911445566' },
    } as never);

    const profile = await profileService.getGuardianProfile('guard_1');
    expect(profile.occupation).toBe('Architect');

    // 2. Submit link request (UC-17, WF-08)
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_1',
      studentCode: 'MAFED/2026/0010',
    } as never);
    vi.spyOn(prisma.parentStudentLink, 'findUnique').mockResolvedValue(null); // No existing link (IC-03)
    vi.spyOn(prisma.parentStudentLink, 'create').mockResolvedValue({
      id: 'link_1',
      guardianId: 'guard_1',
      studentId: 'stud_1',
      relationshipType: 'Mother',
      verificationStatus: 'Pending',
      academicAccess: false,
      financialAccess: false,
      notificationAccess: false,
    } as never);

    const link = await linkService.requestLink({
      guardianId: 'guard_1',
      studentCode: 'MAFED/2026/0010',
      relationshipType: 'Mother',
    });
    expect(link.verificationStatus).toBe('Pending');
    expect(link.academicAccess).toBe(false);

    // 3. ChildContextGuard enforces Uniform 404 while link is Pending (SC-08, TC-085)
    vi.spyOn(prisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      guardianId: 'guard_1',
      studentId: 'stud_1',
      verificationStatus: 'Pending', // Pending = unauthorized
    } as never);

    const pendingCtx = createMockContext(
      { actorCode: ActorCode.ACT_12, personId: 'p_parent_1' },
      { 'x-child-student-id': 'stud_1' },
    );

    await expect(guard.canActivate(pendingCtx as any)).rejects.toMatchObject({
      code: 'ERR-04',
      httpStatus: 404,
    });

    // 4. Registrar verifies parent link & grants access scopes (UC-18, TC-018, EV-04)
    vi.spyOn(prisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      guardianId: 'guard_1',
      studentId: 'stud_1',
      verificationStatus: 'Pending',
    } as never);

    const verifiedLink = await linkService.verifyLink({
      linkId: 'link_1',
      decision: 'Verified',
      verifiedByUserId: 'reg_1',
      academicAccess: true,
      financialAccess: true,
      notificationAccess: true,
    });

    expect(verifiedLink.verificationStatus).toBe('Verified');
    expect(verifiedLink.academicAccess).toBe(true);
    expect(outbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_04_PARENT_LINK_STATUS_CHANGED,
      expect.objectContaining({
        linkId: 'link_1',
        newStatus: 'Verified',
        academicAccess: true,
      }),
      expect.anything(),
    );

    // 5. Designate as primary financial payer (BR-013)
    vi.spyOn(prisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      guardianId: 'guard_1',
      studentId: 'stud_1',
      verificationStatus: 'Verified',
      financialAccess: true,
      notificationAccess: true,
      guardian: {
        person: {
          firstName: 'Meseret',
          lastName: 'Hailu',
          primaryPhone: '+251911445566',
        },
      },
      student: { studentCode: 'MAFED/2026/0010' },
    } as never);

    const primaryContact = await primaryContactService.setPrimaryContact({
      studentId: 'stud_1',
      guardianId: 'guard_1',
      contactType: 'FINANCIAL_PAYER',
      actorUserId: 'reg_1',
      actorCode: ActorCode.ACT_03,
    });
    expect(primaryContact.contactType).toBe('FINANCIAL_PAYER');
    expect(primaryContact.guardianName).toBe('Meseret Hailu');

    // 6. ChildContextGuard allows access for verified child (TC-019)
    vi.spyOn(prisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      guardianId: 'guard_1',
      studentId: 'stud_1',
      verificationStatus: 'Verified',
      academicAccess: true,
      financialAccess: true,
      notificationAccess: true,
    } as never);

    const { switchToHttp, request } = createMockContext(
      { actorCode: ActorCode.ACT_12, personId: 'p_parent_1' },
      { 'x-child-student-id': 'stud_1' },
    );

    const canActivate = await guard.canActivate({ switchToHttp } as any);
    expect(canActivate).toBe(true);
    expect(request.childContext.studentId).toBe('stud_1');

    // 7. Revoke parent link (WF-08, IC-04)
    const revoked = await linkService.revokeLink('link_1', 'reg_1', 'Legal custody change submitted');
    expect(revoked.verificationStatus).toBe('Revoked');
    expect(revoked.academicAccess).toBe(false);

    // 8. Subsequent access immediately blocked with Uniform 404
    vi.spyOn(prisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      verificationStatus: 'Revoked',
    } as never);

    await expect(guard.canActivate(pendingCtx as any)).rejects.toMatchObject({
      code: 'ERR-04',
      httpStatus: 404,
    });
  });
});
