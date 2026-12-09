import { describe, expect, it, vi, beforeEach } from 'vitest';
import { RegistrarEnrollmentService } from '../../src/students/registrar-enrollment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

// Finance gates (C-21, WF-03) are unit-tested in test/finance/enrollment-gates.spec.ts; here they are stubbed so
// these specs can check both outcomes: refused while unpaid, enrolled once Finance has cleared the fees.
const gate = vi.hoisted(() => ({ admission: null as Error | null, returning: null as Error | null }));
vi.mock('../../src/finance/enrollment-billing.js', () => ({
  assertAdmissionFeesCleared: vi.fn(async () => {
    if (gate.admission) throw gate.admission;
  }),
  assertReturningCleared: vi.fn(async () => {
    if (gate.returning) throw gate.returning;
    return { id: 'case_1', caseCode: 'RET-2026-0001', financeCleared: true };
  }),
  linkAdmissionInvoicesTx: vi.fn(async () => undefined),
  linkReturningInvoicesTx: vi.fn(async () => undefined),
  billEnrollmentFeesTx: vi.fn(async () => ({ invoiced: false })),
}));

describe('RegistrarEnrollmentService (UC-13, BR-002, BR-005, WF-03, IC-01, TC-011)', () => {
  let service: RegistrarEnrollmentService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockOutbox: OutboxService;

  beforeEach(() => {
    gate.admission = null;
    mockPrisma = {
      application: { findUnique: vi.fn() },
      student: { findUnique: vi.fn(), count: vi.fn().mockResolvedValue(0) },
      grade: { findUnique: vi.fn().mockResolvedValue({ id: 'grade_9', gradeNumber: 9, name: 'Grade 9', requiresStream: false }) },
      curriculum: { findMany: vi.fn().mockResolvedValue([{ subjectId: 'sub_math', semester: 'Both', maxMarks: 100 }]) },
      subject: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          student: { create: vi.fn().mockResolvedValue({ id: 'stud_1', studentCode: 'MAFED/2026/0001' }) },
          studentEnrollment: { create: vi.fn().mockResolvedValue({ id: 'enr_1', status: 'Active' }) },
          studentCourseRegistration: {
            createMany: vi.fn().mockResolvedValue({ count: 2 }),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            count: vi.fn().mockResolvedValue(2),
          },
          application: { update: vi.fn() },
          seatReservation: { update: vi.fn() },
          seatCapacity: { update: vi.fn() },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    } as unknown as OutboxService;

    service = new RegistrarEnrollmentService(mockPrisma, mockAudit, mockOutbox);
  });

  it('rejects enrollment if application is not found', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue(null);

    await expect(
      service.confirmEnrollment({
        applicationId: 'nonexistent',
        academicYearId: 'year_2026',
        gradeId: 'grade_9',
        enrolledByUserId: 'registrar_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects enrollment if application status is not OfferAccepted (BR-002, WF-03)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
      status: 'Submitted', // Not OfferAccepted
      applicantPersonId: 'person_1',
    } as never);

    await expect(
      service.confirmEnrollment({
        applicationId: 'app_1',
        academicYearId: 'year_2026',
        gradeId: 'grade_9',
        enrolledByUserId: 'registrar_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects enrollment if student already enrolled for this person (IC-01)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
      status: 'OfferAccepted',
      applicantPersonId: 'person_existing',
      offers: [],
    } as never);

    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'existing_student_id',
      studentCode: 'MAFED/2025/0042',
    } as never);

    await expect(
      service.confirmEnrollment({
        applicationId: 'app_1',
        academicYearId: 'year_2026',
        gradeId: 'grade_9',
        enrolledByUserId: 'registrar_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('refuses enrollment while the admission fees are unpaid (finance gates, C-21)', async () => {
    gate.admission = Object.assign(new Error('Registration fees are not paid'), { subCode: 'REGISTRATION_FEES_UNPAID' });
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1', status: 'OfferAccepted', applicantPersonId: 'person_fresh', pathway: 'New', offers: [],
    } as never);
    await expect(
      service.confirmEnrollment({ applicationId: 'app_1', academicYearId: 'year_2026', gradeId: 'grade_9', enrolledByUserId: 'registrar_1' }),
    ).rejects.toMatchObject({ subCode: 'REGISTRATION_FEES_UNPAID' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('officially enrolls applicant: creates Student, StudentEnrollment, and emits EV-03 (TC-011)', async () => {
    vi.spyOn(mockPrisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
      status: 'OfferAccepted',
      applicantPersonId: 'person_fresh',
      pathway: 'New',
      offers: [
        {
          id: 'off_1',
          status: 'OfferAccepted',
          seatReservationId: 'res_1',
          seatReservation: { seatCapacityId: 'cap_1' },
        },
      ],
    } as never);

    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue(null);
    vi.spyOn(mockPrisma.student, 'count').mockResolvedValue(15); // Will generate sequence 0016

    const result = await service.confirmEnrollment({
      applicationId: 'app_1',
      academicYearId: 'year_2026',
      gradeId: 'grade_9',
      enrolledByUserId: 'registrar_1',
    });

    expect(result.student).toBeDefined();
    expect(result.enrollment).toBeDefined();
    expect(mockOutbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_03_STUDENT_OFFICIALLY_ENROLLED,
      expect.objectContaining({
        studentCode: expect.stringMatching(/^MAFED\/\d{4}\/0016$/),
        academicYearId: 'year_2026',
        gradeId: 'grade_9',
        enrolledByUserId: 'registrar_1',
      }),
      expect.anything(),
    );
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'Student',
        action: 'CREATE',
      }),
      expect.anything(),
    );
  });
});
