import { describe, expect, it, vi, beforeEach } from 'vitest';
import { RegistrarEnrollmentService } from '../../src/students/registrar-enrollment.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { OutboxEventType, SmisDomainError } from '@mafed/shared';

describe('RegistrarEnrollmentService (UC-13, BR-002, BR-005, WF-03, IC-01, TC-011)', () => {
  let service: RegistrarEnrollmentService;
  let mockPrisma: PrismaService;
  let mockAudit: AuditLogService;
  let mockOutbox: OutboxService;

  beforeEach(() => {
    mockPrisma = {
      application: { findUnique: vi.fn() },
      student: { findUnique: vi.fn(), count: vi.fn().mockResolvedValue(0) },
      grade: { findUnique: vi.fn().mockResolvedValue({ id: 'grade_9', name: 'Grade 9', requiresStream: false }) },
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
