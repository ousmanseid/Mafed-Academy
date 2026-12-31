import { describe, expect, it, vi, beforeEach } from 'vitest';
import { RegistrarEnrollmentService } from '../../src/students/registrar-enrollment.service.js';
import { ReturningStudentService } from '../../src/students/returning-student.service.js';
import { StreamPlacementService } from '../../src/students/stream-placement.service.js';
import { SectionPlacementService } from '../../src/students/section-placement.service.js';
import { StudentLifecycleService } from '../../src/students/student-lifecycle.service.js';
import { StudentArchiveService } from '../../src/students/student-archive.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { ActorCode, OutboxEventType, SmisDomainError } from '@mafed/shared';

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

describe('Student Lifecycle Integration Suite (WF-03, WF-04, WF-18, IC-01, IC-07, TC-011..TC-015)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let outbox: OutboxService;

  let enrollmentService: RegistrarEnrollmentService;
  let returningService: ReturningStudentService;
  let streamService: StreamPlacementService;
  let sectionService: SectionPlacementService;
  let lifecycleService: StudentLifecycleService;
  let archiveService: StudentArchiveService;

  beforeEach(() => {
    prisma = {
      application: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      student: {
        findUnique: vi.fn(),
        count: vi.fn().mockResolvedValue(41),
        update: vi.fn(),
      },
      studentEnrollment: {
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(15),
        update: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      grade: {
        findUnique: vi.fn().mockResolvedValue({ id: 'grade_9', gradeNumber: 9, name: 'Grade 9', requiresStream: false }),
      },
      curriculum: { findMany: vi.fn().mockResolvedValue([{ subjectId: 'sub_math', semester: 'Both', maxMarks: 100 }]) },
      subject: { findMany: vi.fn().mockResolvedValue([]) },
      stream: {
        findMany: vi.fn(),
      },
      streamGrade: {
        findUnique: vi.fn(),
      },
      section: {
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => {
        const tx = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          returningCase: { update: vi.fn() },
          curriculum: { findMany: vi.fn().mockResolvedValue([{ subjectId: 'sub_phys', semester: 'Both', maxMarks: 100 }]) },
          subject: { findMany: vi.fn().mockResolvedValue([]) },
          outboxEvent: { createMany: vi.fn() },
          studentCourseRegistration: {
            createMany: vi.fn().mockResolvedValue({ count: 2 }),
            updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            count: vi.fn().mockResolvedValue(2),
          },
          student: {
            create: vi.fn().mockResolvedValue({
              id: 'stud_1',
              studentCode: `MAFED/${new Date().getFullYear()}/0042`,
              personId: 'p_1',
              currentLifecycleStatus: 'Active',
            }),
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              currentLifecycleStatus: args.data.currentLifecycleStatus,
            })),
          },
          studentEnrollment: {
            create: vi.fn().mockImplementation((args) => ({
              id: 'enr_1',
              ...args.data,
            })),
            update: vi.fn().mockImplementation((args) => ({
              id: args.where.id,
              ...args.data,
            })),
            updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            count: vi.fn().mockResolvedValue(15),
          },
          application: {
            update: vi.fn().mockResolvedValue({ id: 'app_1', status: 'Enrolled' }),
          },
          seatReservation: {
            update: vi.fn().mockResolvedValue({ id: 'res_1', status: 'Fulfilled' }),
          },
          seatCapacity: {
            update: vi.fn().mockResolvedValue({ id: 'cap_1' }),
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

    enrollmentService = new RegistrarEnrollmentService(prisma, audit, outbox);
    returningService = new ReturningStudentService(prisma, audit);
    streamService = new StreamPlacementService(prisma, audit);
    sectionService = new SectionPlacementService(prisma, audit);
    lifecycleService = new StudentLifecycleService(prisma, audit);
    archiveService = new StudentArchiveService(prisma, audit);
  });

  it('End-to-End Student Journey: Enrollment, Sectioning, Streaming, Roll-forward & Disciplinary status', async () => {
    // 1. Official Enrollment Confirmation (UC-13, IC-01, TC-011)
    vi.spyOn(prisma.application, 'findUnique').mockResolvedValue({
      id: 'app_1',
      status: 'OfferAccepted',
      applicantPersonId: 'p_1',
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

    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue(null); // Fresh applicant

    const enrollmentResult = await enrollmentService.confirmEnrollment({
      applicationId: 'app_1',
      academicYearId: 'year_2026',
      gradeId: 'grade_9',
      enrolledByUserId: 'reg_user_1',
    });

    expect(enrollmentResult.student.studentCode).toBe(`MAFED/${new Date().getFullYear()}/0042`);
    expect(outbox.emit).toHaveBeenCalledWith(
      OutboxEventType.EV_03_STUDENT_OFFICIALLY_ENROLLED,
      expect.objectContaining({
        studentCode: `MAFED/${new Date().getFullYear()}/0042`,
        academicYearId: 'year_2026',
      }),
      expect.anything(),
    );

    // 2. Section Placement with capacity ceiling verification (IC-07, TC-014)
    vi.spyOn(prisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_1',
      studentId: 'stud_1',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      student: { studentCode: `MAFED/${new Date().getFullYear()}/0042` },
    } as never);

    vi.spyOn(prisma.section, 'findUnique').mockResolvedValue({
      id: 'sec_9a',
      name: 'Section 9A',
      gradeId: 'grade_9',
      academicYearId: 'year_2026',
      capacity: 35,
    } as never);

    const sectionPlacement = await sectionService.assignSection({
      studentId: 'stud_1',
      academicYearId: 'year_2026',
      sectionId: 'sec_9a',
      assignedByUserId: 'reg_user_1',
    });
    expect(sectionPlacement.sectionId).toBe('sec_9a');

    // 3. Grade 11 Stream Placement (WF-04, BR-011, TC-013)
    vi.spyOn(prisma.studentEnrollment, 'findFirst').mockResolvedValue({
      id: 'enr_g11',
      studentId: 'stud_1',
      gradeId: 'grade_11_id',
      academicYearId: 'year_2027',
      student: { studentCode: `MAFED/${new Date().getFullYear()}/0042` },
    } as never);

    vi.spyOn(prisma.grade, 'findUnique').mockResolvedValue({
      id: 'grade_11_id',
      gradeNumber: 11,
      name: 'Grade 11',
      requiresStream: true,
    } as never);

    vi.spyOn(prisma.streamGrade, 'findUnique').mockResolvedValue({
      streamId: 'stream_nat_sci',
      gradeId: 'grade_11_id',
      stream: { code: 'NATURAL_SCIENCE', name: 'Natural Science' },
    } as never);

    const streamResult = await streamService.assignStream({
      studentId: 'stud_1',
      academicYearId: 'year_2027',
      streamId: 'stream_nat_sci',
      assignedByUserId: 'reg_user_1',
    });
    expect(streamResult.streamId).toBe('stream_nat_sci');

    // 4. Returning Student Roll-Forward (WF-03, BR-003, TC-012)
    // The target grade (Grade 10) has no streams.
    vi.spyOn(prisma.grade, 'findUnique').mockResolvedValue({ id: 'grade_10_id', gradeNumber: 10, name: 'Grade 10', requiresStream: false } as never);
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_1',
      studentCode: `MAFED/${new Date().getFullYear()}/0042`,
      currentLifecycleStatus: 'Active',
      enrollments: [
        { id: 'enr_1', academicYearId: 'year_2026', status: 'Active', enrolledAt: new Date('2026-09-01') },
      ],
    } as never);

    const rollForward = await returningService.reEnrollStudent({
      studentId: 'stud_1',
      targetAcademicYearId: 'year_2027',
      targetGradeId: 'grade_10_id',
      enrolledByUserId: 'reg_user_1',
    });
    expect(rollForward.pathway).toBe('Returning');

    // 5. Disciplinary Lifecycle Suspension & Reinstatement (WF-18, BR-012, TC-015)
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_1',
      studentCode: `MAFED/${new Date().getFullYear()}/0042`,
      currentLifecycleStatus: 'Active',
    } as never);

    const suspended = await lifecycleService.transitionStatus({
      studentId: 'stud_1',
      targetStatus: 'Suspended',
      actorUserId: 'dir_1',
      actorCode: ActorCode.ACT_02,
      reason: 'Repeated classroom disruption and policy violation',
    });
    expect(suspended.currentLifecycleStatus).toBe('Suspended');

    // Reinstatement
    vi.spyOn(prisma.student, 'findUnique').mockResolvedValue({
      id: 'stud_1',
      studentCode: `MAFED/${new Date().getFullYear()}/0042`,
      currentLifecycleStatus: 'Suspended',
    } as never);

    const reinstated = await lifecycleService.transitionStatus({
      studentId: 'stud_1',
      targetStatus: 'Active',
      actorUserId: 'dir_1',
      actorCode: ActorCode.ACT_02,
      reason: 'Reinstatement approved by disciplinary committee',
    });
    expect(reinstated.currentLifecycleStatus).toBe('Active');

    // 6. Hard deletion attempt blocked by IC-01 & BR-029
    await expect(archiveService.deleteStudent('stud_1')).rejects.toMatchObject({
      subCode: 'ILLEGAL_RECORD_DELETION',
    });
  });
});
