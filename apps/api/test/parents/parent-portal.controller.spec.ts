import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ParentPortalController } from '../../src/parents/parent-portal.controller.js';
import { GuardianProfileService } from '../../src/parents/guardian-profile.service.js';
import { ParentStudentLinkService } from '../../src/parents/parent-student-link.service.js';
import { PrimaryContactService } from '../../src/parents/primary-contact.service.js';
import { ActorCode } from '@mafed/shared';

describe('ParentPortalController (MOD-05, UC-17..UC-19)', () => {
  let controller: ParentPortalController;
  let mockProfile: GuardianProfileService;
  let mockLink: ParentStudentLinkService;
  let mockPrimary: PrimaryContactService;

  beforeEach(() => {
    mockProfile = {
      getOrCreateGuardianForPerson: vi.fn().mockResolvedValue({ id: 'guard_1', personId: 'p_1' }),
      updateGuardianProfile: vi.fn().mockResolvedValue({ id: 'guard_1', occupation: 'Architect' }),
      getGuardianChildren: vi.fn().mockResolvedValue([{ id: 'link_1', studentId: 'stud_1' }]),
    } as unknown as GuardianProfileService;

    mockLink = {
      requestLink: vi.fn().mockResolvedValue({ id: 'link_new', verificationStatus: 'Pending' }),
      verifyLink: vi.fn().mockResolvedValue({ id: 'link_1', verificationStatus: 'Verified' }),
      revokeLink: vi.fn().mockResolvedValue({ id: 'link_1', verificationStatus: 'Revoked' }),
    } as unknown as ParentStudentLinkService;

    mockPrimary = {
      setPrimaryContact: vi.fn().mockResolvedValue({ studentId: 'stud_1', contactType: 'FINANCIAL_PAYER' }),
    } as unknown as PrimaryContactService;

    controller = new ParentPortalController(mockProfile, mockLink, mockPrimary);
  });

  it('retrieves profile for logged-in guardian', async () => {
    const fakeSession = { personId: 'p_1', actorCode: ActorCode.ACT_10 } as any;
    const res = await controller.getProfile(fakeSession);
    expect(res.id).toBe('guard_1');
    expect(mockProfile.getOrCreateGuardianForPerson).toHaveBeenCalledWith('p_1');
  });

  it('submits parent link request (UC-17)', async () => {
    const fakeSession = { personId: 'p_1', actorCode: ActorCode.ACT_10 } as any;
    const res = await controller.requestLink(
      {
        studentCode: 'MAFED/2026/0001',
        relationshipType: 'Mother',
      },
      fakeSession,
    );
    expect(res.verificationStatus).toBe('Pending');
    expect(mockLink.requestLink).toHaveBeenCalledWith(
      expect.objectContaining({
        guardianId: 'guard_1',
        studentCode: 'MAFED/2026/0001',
      }),
    );
  });

  it('verifies parent link by Registrar (UC-18)', async () => {
    const fakeSession = { userId: 'reg_1', actorCode: ActorCode.ACT_03 } as any;
    const res = await controller.verifyLink(
      {
        linkId: '123e4567-e89b-12d3-a456-426614174000',
        decision: 'Verified',
        academicAccess: true,
        financialAccess: true,
        notificationAccess: true,
      },
      fakeSession,
    );
    expect(res.verificationStatus).toBe('Verified');
    expect(mockLink.verifyLink).toHaveBeenCalled();
  });

  it('provides verified child overview from childContext (UC-19)', async () => {
    const fakeReq = {
      childContext: {
        studentId: 'stud_1',
        academicAccess: true,
        financialAccess: true,
        notificationAccess: true,
      },
    };
    const overview = await controller.getChildOverview(fakeReq);
    expect(overview.studentId).toBe('stud_1');
    expect(overview.academicAccessGranted).toBe(true);
  });
});
