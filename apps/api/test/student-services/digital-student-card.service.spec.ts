import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DigitalStudentCardService } from '../../src/student-services/digital-student-card.service.js';

describe('DigitalStudentCardService (MOD-14, FR-023, TC-064, TC-065)', () => {
  let service: DigitalStudentCardService;
  let mockPrisma: any;
  let mockAudit: any;

  beforeEach(() => {
    mockPrisma = {
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
      studentEnrollment: {
        findUnique: vi.fn(),
      },
      digitalIdCard: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    };

    mockAudit = {
      log: vi.fn().mockResolvedValue({ id: 'aud-1' }),
    };

    service = new DigitalStudentCardService(mockPrisma, mockAudit);
  });

  it('rejects card issuance when student enrollment is not Active', async () => {
    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: 'enr-withdrawn',
      status: 'Withdrawn',
      student: { person: { firstName: 'Sara' } },
      section: { grade: { name: 'Grade 9' } },
    });

    await expect(
      service.issueDigitalCard('enr-withdrawn', 'registrar-1'),
    ).rejects.toThrow(/Enrollment must be Active/);
  });

  it('issues digital student card with MAFED-ID sequence and cryptographic QR token (TC-064, TC-065)', async () => {
    const currentYear = new Date().getFullYear();

    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: 'enr-101',
      status: 'Active',
      student: {
        studentIdNumber: 'MAFED-STU-00123',
        person: {
          firstName: 'Bethlehem',
          fatherName: 'Tefera',
          grandfatherName: 'Worku',
        },
      },
      section: {
        name: 'Section A',
        grade: { name: 'Grade 10' },
        academicYear: { code: '2026/27' },
      },
    });

    mockPrisma.digitalIdCard.findFirst.mockResolvedValue(null);
    mockPrisma.digitalIdCard.findMany.mockResolvedValue([{ cardSerial: `MAFED-ID-${currentYear}-000007` }]);
    mockPrisma.digitalIdCard.count.mockResolvedValue(7);

    mockPrisma.digitalIdCard.create.mockImplementation(async ({ data }: any) => ({
      id: 'card-uuid-1',
      ...data,
    }));

    const result = await service.issueDigitalCard('enr-101', 'registrar-1');

    expect(result.cardSerial).toBe(`MAFED-ID-${currentYear}-000008`);
    expect(result.status).toBe('Active');
    expect(result.qrTokenHash).toHaveLength(64);
    expect(result.student.fullName).toBe('Bethlehem Tefera Worku');
    expect(result.student.studentCode).toBe('MAFED-STU-00123');
    expect(result.qrPayload).toContain('MAFED Academy');
    expect(result.qrPayload).toContain(result.cardSerial);

    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DIGITAL_ID_CARD_ISSUED',
        entityId: 'card-uuid-1',
      }),
      expect.anything(),
    );
  });

  it('authenticates valid active digital card and resolves academic attributes', async () => {
    mockPrisma.digitalIdCard.findUnique.mockResolvedValue({
      id: 'card-1',
      cardSerial: 'MAFED-ID-2026-000008',
      studentEnrollmentId: 'enr-101',
      qrTokenHash: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
      status: 'Active',
      issuedAt: new Date('2026-09-10T08:00:00Z'),
    });

    mockPrisma.studentEnrollment.findUnique.mockResolvedValue({
      id: 'enr-101',
      student: {
        studentIdNumber: 'MAFED-STU-00123',
        person: {
          firstName: 'Bethlehem',
          fatherName: 'Tefera',
        },
      },
      section: {
        name: 'Section A',
        grade: { name: 'Grade 10' },
        academicYear: { code: '2026/27' },
      },
    });

    // The QR code carries the first 16 hex characters of the token hash.
    // The value the card's own QR code holds.
    const verification = await service.verifyDigitalCard('MAFED-ID-2026-000008.abcdef0123456789');

    expect(verification.valid).toBe(true);
    expect(verification.studentName).toBe('Bethlehem Tefera');
    expect(verification.grade).toBe('Grade 10');
    expect(verification.section).toBe('Section A');
    expect(verification.institution).toBe('MAFED Academy');
  });

  it('never reveals the holder from the sequential serial alone (prefix required, >= 16 chars)', async () => {
    mockPrisma.digitalIdCard.findUnique.mockResolvedValue({
      id: 'card-1',
      cardSerial: 'MAFED-ID-2026-000008',
      studentEnrollmentId: 'enr-101',
      qrTokenHash: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
      status: 'Active',
      issuedAt: new Date('2026-09-10T08:00:00Z'),
    });
    for (const prefix of [undefined, '', 'abcdef01', 'ffffffffffffffff']) {
      const verification = await service.verifyDigitalCard('MAFED-ID-2026-000008', prefix);
      expect(verification.valid).toBe(false);
      expect(verification.studentName).toBeUndefined();
    }
    expect((await service.verifyDigitalCard('MAFED-ID-2026-000008.ffffffffffffffff')).valid).toBe(false);
    expect(mockPrisma.studentEnrollment.findUnique).not.toHaveBeenCalled();
  });

  it('rejects verification for revoked cards', async () => {
    mockPrisma.digitalIdCard.findUnique.mockResolvedValue({
      id: 'card-revoked',
      cardSerial: 'MAFED-ID-2026-000009',
      status: 'Revoked',
    });

    const verification = await service.verifyDigitalCard('MAFED-ID-2026-000009');
    expect(verification.valid).toBe(false);
    expect(verification.message).toContain('revoked');
  });
});
