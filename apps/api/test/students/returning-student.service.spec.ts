import { describe, expect, it, vi, beforeEach } from 'vitest';
import { ReturningStudentService } from '../../src/students/returning-student.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { SmisDomainError } from '@mafed/shared';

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

describe('ReturningStudentService (WF-03, BR-003, TC-012)', () => {
  let service: ReturningStudentService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;

  beforeEach(() => {
    gate.returning = null;
    mockPrisma = {
      student: { findUnique: vi.fn() },
      grade: { findUnique: vi.fn().mockResolvedValue({ id: 'grade_10', gradeNumber: 10, name: 'Grade 10', requiresStream: false }) },
      curriculum: { findMany: vi.fn().mockResolvedValue([{ subjectId: 'sub_math', semester: 'Both', maxMarks: 100 }]) },
      subject: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(async (cb) => {
        const fakeTx = {
          studentCourseRegistration: {
            createMany: vi.fn().mockResolvedValue({ count: 2 }),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            count: vi.fn().mockResolvedValue(2),
          },
          returningCase: { update: vi.fn() },
          studentEnrollment: {
            update: vi.fn(),
            create: vi.fn().mockResolvedValue({ id: 'enr_new', pathway: 'Returning', status: 'Active' }),
          },
        };
        return await cb(fakeTx);
      }),
    } as unknown as PrismaService;

    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogService;

    service = new ReturningStudentService(mockPrisma, mockAudit);
  });

  it('rejects re-enrollment if student does not exist', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue(null);

    await expect(
      service.reEnrollStudent({
        studentId: 'stud_nonexistent',
        targetAcademicYearId: 'year_2026',
        targetGradeId: 'grade_10',
        enrolledByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects re-enrollment if student is Withdrawn or Suspended (BR-003)', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_withdrawn',
      studentCode: 'MAFED/2024/0010',
      currentLifecycleStatus: 'Withdrawn',
      enrollments: [],
    } as never);

    await expect(
      service.reEnrollStudent({
        studentId: 'stud_withdrawn',
        targetAcademicYearId: 'year_2026',
        targetGradeId: 'grade_10',
        enrolledByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('rejects re-enrollment if student is already enrolled in the target academic year', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_already_enrolled',
      studentCode: 'MAFED/2025/0022',
      currentLifecycleStatus: 'Active',
      enrollments: [
        {
          id: 'enr_existing',
          academicYearId: 'year_2026',
          status: 'Active',
        },
      ],
    } as never);

    await expect(
      service.reEnrollStudent({
        studentId: 'stud_already_enrolled',
        targetAcademicYearId: 'year_2026',
        targetGradeId: 'grade_10',
        enrolledByUserId: 'reg_1',
      }),
    ).rejects.toThrow(SmisDomainError);
  });

  it('refuses re-enrollment until Finance has cleared the returning case (WF-03)', async () => {
    gate.returning = Object.assign(new Error('Finance clearance is required'), { subCode: 'FINANCE_CLEARANCE_REQUIRED' });
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_valid', studentCode: 'MAFED/2025/0055', currentLifecycleStatus: 'Active', enrollments: [],
    } as never);
    await expect(
      service.reEnrollStudent({ studentId: 'stud_valid', targetAcademicYearId: 'year_2026', targetGradeId: 'grade_10', enrolledByUserId: 'reg_1' }),
    ).rejects.toMatchObject({ subCode: 'FINANCE_CLEARANCE_REQUIRED' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('successfully re-enrolls active returning student with Returning pathway (TC-012)', async () => {
    vi.spyOn(mockPrisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_valid',
      studentCode: 'MAFED/2025/0055',
      currentLifecycleStatus: 'Active',
      enrollments: [
        {
          id: 'enr_prev',
          academicYearId: 'year_2025',
          status: 'Active',
          enrolledAt: new Date('2025-09-01'),
        },
      ],
    } as never);

    const enrollment = await service.reEnrollStudent({
      studentId: 'stud_valid',
      targetAcademicYearId: 'year_2026',
      targetGradeId: 'grade_10',
      enrolledByUserId: 'reg_1',
    });

    expect(enrollment.pathway).toBe('Returning');
    expect(enrollment.status).toBe('Active');
    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'StudentEnrollment',
        action: 'CREATE',
      }),
      expect.anything(),
    );
  });
});
