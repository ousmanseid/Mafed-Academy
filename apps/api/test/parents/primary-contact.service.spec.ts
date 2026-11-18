import { describe, expect, it, vi, beforeEach } from 'vitest';
import { PrimaryContactService } from '../../src/parents/primary-contact.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

describe('PrimaryContactService (BR-013, MOD-05)', () => {
  let service: PrimaryContactService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      parentStudentLink: {
        findUnique: vi.fn(),
        findMany: vi.fn(),
      },
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new PrimaryContactService(mockPrisma, mockAudit);
  });

  it('rejects designation if link does not exist', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue(null);

    await expect(
      service.setPrimaryContact({
        studentId: 'stud_1',
        guardianId: 'guard_1',
        contactType: 'FINANCIAL_PAYER',
        actorUserId: 'reg_1',
        actorCode: ActorCode.ACT_03,
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects designation if link is not Verified (IC-04)', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      verificationStatus: 'Pending',
      guardian: { person: { firstName: 'Ali', lastName: 'Ousman' } },
      student: { studentCode: 'MAFED/2026/0001' },
    } as never);

    await expect(
      service.setPrimaryContact({
        studentId: 'stud_1',
        guardianId: 'guard_1',
        contactType: 'FINANCIAL_PAYER',
        actorUserId: 'reg_1',
        actorCode: ActorCode.ACT_03,
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects designation if financialAccess is not granted', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      verificationStatus: 'Verified',
      financialAccess: false, // Not granted
      notificationAccess: true,
      guardian: { person: { firstName: 'Ali', lastName: 'Ousman' } },
      student: { studentCode: 'MAFED/2026/0001' },
    } as never);

    await expect(
      service.setPrimaryContact({
        studentId: 'stud_1',
        guardianId: 'guard_1',
        contactType: 'FINANCIAL_PAYER',
        actorUserId: 'reg_1',
        actorCode: ActorCode.ACT_03,
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('successfully designates primary financial payer and records audit log (BR-013)', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findUnique').mockResolvedValue({
      id: 'link_1',
      verificationStatus: 'Verified',
      financialAccess: true,
      notificationAccess: true,
      guardian: {
        person: {
          firstName: 'Fatima',
          lastName: 'Ahmed',
          primaryPhone: '+251911998877',
          primaryEmail: 'fatima@example.com',
        },
      },
      student: { studentCode: 'MAFED/2026/0001' },
    } as never);

    const result = await service.setPrimaryContact({
      studentId: 'stud_1',
      guardianId: 'guard_1',
      contactType: 'FINANCIAL_PAYER',
      actorUserId: 'reg_1',
      actorCode: ActorCode.ACT_03,
    });

    expect(result.contactType).toBe('FINANCIAL_PAYER');
    expect(result.guardianName).toBe('Fatima Ahmed');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Student',
        action: 'UPDATE',
      }),
    );
  });

  it('retrieves primary contacts for a student', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findMany').mockResolvedValue([
      {
        guardianId: 'guard_1',
        relationshipType: 'Mother',
        financialAccess: true,
        notificationAccess: true,
        guardian: { person: { firstName: 'Fatima', lastName: 'Ahmed', primaryPhone: '+251911998877' } },
      },
    ] as never);

    const contacts = await service.getPrimaryContacts('stud_1');
    expect(contacts.primaryFinancialPayer?.name).toBe('Fatima Ahmed');
    expect(contacts.primaryEmergencyContact?.name).toBe('Fatima Ahmed');
  });
});
