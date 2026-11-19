import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GuardianProfileService } from '../../src/parents/guardian-profile.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('GuardianProfileService (MOD-05, BR-013)', () => {
  let service: GuardianProfileService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    mockPrisma = {
      guardian: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
      person: {
        findUnique: vi.fn(),
      },
      parentStudentLink: {
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          guardian: {
            update: vi.fn().mockResolvedValue({ id: 'guard_1', occupation: 'Engineer', preferredChannel: 'SMS' }),
          },
          person: {
            update: vi.fn().mockResolvedValue({ id: 'person_1', primaryPhone: '+251911223344' }),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new GuardianProfileService(mockPrisma, mockAudit);
  });

  it('throws not found if guardian does not exist', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue(null);

    await expect(service.getGuardianProfile('guard_nonexistent')).rejects.toThrow(
      SmisDomainError,
    );
  });

  it('creates new guardian entity if one does not exist for person', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue(null);
    vi.spyOn(mockPrisma.person, 'findUnique').mockResolvedValue({
      id: 'person_1',
      firstName: 'Almaz',
      lastName: 'Tadesse',
    } as never);
    vi.spyOn(mockPrisma.guardian, 'create').mockResolvedValue({
      id: 'guard_new',
      personId: 'person_1',
      preferredChannel: 'SMS',
    } as never);

    const result = await service.getOrCreateGuardianForPerson('person_1');
    expect(result.id).toBe('guard_new');
    expect(mockPrisma.guardian.create).toHaveBeenCalled();
  });

  it('updates guardian profile and person phone with audit log (BR-013)', async () => {
    vi.spyOn(mockPrisma.guardian, 'findUnique').mockResolvedValue({
      id: 'guard_1',
      personId: 'person_1',
      occupation: 'Teacher',
      preferredChannel: 'EMAIL',
      person: { primaryPhone: '+251911000000', primaryEmail: 'parent@example.com' },
    } as never);

    const updated = await service.updateGuardianProfile(
      'guard_1',
      { occupation: 'Engineer', primaryPhone: '+251911223344' },
      'user_1',
    );

    expect(updated.occupation).toBe('Engineer');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Guardian',
        action: 'UPDATE',
      }),
      expect.anything(),
    );
  });

  it('returns all linked children for guardian (IC-04)', async () => {
    vi.spyOn(mockPrisma.parentStudentLink, 'findMany').mockResolvedValue([
      {
        id: 'link_1',
        guardianId: 'guard_1',
        studentId: 'stud_1',
        verificationStatus: 'Verified',
        academicAccess: true,
        financialAccess: true,
      },
    ] as never);

    const children = await service.getGuardianChildren('guard_1');
    expect(children).toHaveLength(1);
    expect(children[0].verificationStatus).toBe('Verified');
  });
});
