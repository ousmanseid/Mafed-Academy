import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { LeadershipAppointmentService } from '../../src/staff/leadership-appointment.service.js';
import { SmisDomainError } from '@mafed/shared';

describe('MarkVerificationService (MOD-08, WF-07, BR-018, IC-05, SC-06, TC-033, TC-037)', () => {
  let service: MarkVerificationService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockAppointmentService: any;
  let current: any;
  const setSubmission = (row: any) => {
    current = { sectionId: 'section-9a', examinationId: 'exam-1', subjectId: 'sub-1', ...row };
  };

  const subId = 'sub-1111';
  const teacherUserId = 'teacher-1';
  const deptHeadUserId = 'dept-head-2';
  const gradeHeadUserId = 'grade-head-3';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockAppointmentService = {
      hasActiveAppointment: vi.fn().mockResolvedValue(true),
    };

    current = null;
    mockPrisma = {
      // Stateful submission row: updateMany applies the status guard like the database does.
      markSubmission: {
        findUnique: vi.fn(async () => current),
        updateMany: vi.fn(async ({ where, data }: any) => {
          if (current && current.id === where.id && where.status.in.includes(current.status)) {
            current = { ...current, ...data };
            return { count: 1 };
          }
          return { count: 0 };
        }),
        update: vi.fn(),
      },
      userAccount: { findUnique: vi.fn(async ({ where }: any) => ({ personId: `person-of-${where.id}` })) },
      subject: { findUnique: vi.fn().mockResolvedValue({ departmentId: 'dept-science' }) },
      section: { findUnique: vi.fn().mockResolvedValue({ gradeId: 'grade-9' }) },
      appointment: {
        // Appointed: dept head over dept-science, grade head over grade-9 (active appointments of the reviewer).
        findMany: vi.fn(async ({ where }: any) => {
          const reviewer = where.employee.person.userAccount.id;
          if (where.appointmentType === 'DepartmentHead' && reviewer === deptHeadUserId) {
            return [{ id: 'appt-DepartmentHead', departmentId: 'dept-science', gradeId: null }];
          }
          if (where.appointmentType === 'HeadOfGrade' && reviewer === gradeHeadUserId) {
            return [{ id: 'appt-HeadOfGrade', departmentId: null, gradeId: 'grade-9' }];
          }
          return [];
        }),
      },
      markApproval: {
        create: vi.fn(),
      },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue([{ id: 'c1' }]),
      },
      studentMark: {
        updateMany: vi.fn().mockResolvedValue({ count: 5 }),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new MarkVerificationService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockAppointmentService as unknown as LeadershipAppointmentService,
    );
  });

  describe('Tier 1: Department Head Review (TC-037, UAT-04)', () => {
    it('should approve subject marks and update status to SubjectApproved', async () => {
      setSubmission({
        id: subId,
        submittedByUserId: teacherUserId,
        status: 'Submitted',
        examinationId: 'exam-1',
        subjectId: 'sub-1',
      });

      mockPrisma.markSubmission.update.mockResolvedValue({
        id: subId,
        status: 'SubjectApproved',
      });

      mockPrisma.markApproval.create.mockResolvedValue({
        id: 'appr-1',
        markSubmissionId: subId,
        approvalStage: 'DepartmentHead',
        decision: 'Approved',
      });

      const result = await service.reviewDepartmentSubjectMarks(
        {
          markSubmissionId: subId,
          decision: 'Approved',
        },
        deptHeadUserId,
      );

      expect(result.submission.status).toBe('SubjectApproved');
      expect(mockPrisma.markApproval.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            approvalStage: 'DepartmentHead',
            decision: 'Approved',
          }),
        }),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should strictly reject self-approval when Dept Head is also the submitter (IC-05, SC-06, TC-037)', async () => {
      setSubmission({
        id: subId,
        submittedByUserId: deptHeadUserId, // Same as approver!
        status: 'Submitted',
      });

      await expect(
        service.reviewDepartmentSubjectMarks(
          {
            markSubmissionId: subId,
            decision: 'Approved',
          },
          deptHeadUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should unlock marks back to Draft when marks are Returned with comments', async () => {
      setSubmission({
        id: subId,
        submittedByUserId: teacherUserId,
        status: 'Submitted',
        examinationId: 'exam-1',
        subjectId: 'sub-1',
      });

      mockPrisma.markSubmission.update.mockResolvedValue({
        id: subId,
        status: 'ReturnedToTeacher',
      });

      const result = await service.reviewDepartmentSubjectMarks(
        {
          markSubmissionId: subId,
          decision: 'Returned',
          comments: 'Please verify the final exam scores for Section 9A',
        },
        deptHeadUserId,
      );

      expect(result.submission.status).toBe('ReturnedToTeacher');
      expect(mockPrisma.studentMark.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'Draft' },
        }),
      );
    });

    it('should reject Returned decision if comments are empty', async () => {
      setSubmission({
        id: subId,
        submittedByUserId: teacherUserId,
        status: 'Submitted',
      });

      await expect(
        service.reviewDepartmentSubjectMarks(
          {
            markSubmissionId: subId,
            decision: 'Returned',
            comments: '   ',
          },
          deptHeadUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('Tier 2: Head of Grade Review (BR-018, TC-033)', () => {
    it('should approve subject-approved marks and update status to GradeApproved', async () => {
      setSubmission({
        id: subId,
        submittedByUserId: teacherUserId,
        status: 'SubjectApproved',
        examinationId: 'exam-1',
        subjectId: 'sub-1',
      });

      mockPrisma.markSubmission.update.mockResolvedValue({
        id: subId,
        status: 'GradeApproved',
      });

      const result = await service.reviewHeadOfGradeMarks(
        {
          markSubmissionId: subId,
          decision: 'Approved',
        },
        gradeHeadUserId,
      );

      expect(result.submission.status).toBe('GradeApproved');
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should reject Head of Grade review if marks are not SubjectApproved first', async () => {
      setSubmission({
        id: subId,
        submittedByUserId: teacherUserId,
        status: 'Submitted', // Still at tier 1!
      });

      await expect(
        service.reviewHeadOfGradeMarks(
          {
            markSubmissionId: subId,
            decision: 'Approved',
          },
          gradeHeadUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });
  });

  describe('Scope, return routing and Registrar return (WF-06, BR-019)', () => {
    it('rejects a Department Head outside the subject department (DEPARTMENT_SCOPE_MISMATCH)', async () => {
      setSubmission({ id: subId, submittedByUserId: teacherUserId, status: 'Submitted' });
      mockPrisma.subject.findUnique.mockResolvedValue({ departmentId: 'dept-languages' });
      await expect(
        service.reviewDepartmentSubjectMarks({ markSubmissionId: subId, decision: 'Approved' }, deptHeadUserId),
      ).rejects.toMatchObject({ httpStatus: 403, subCode: 'DEPARTMENT_SCOPE_MISMATCH' });
      expect(current.status).toBe('Submitted');
    });

    it('rejects a Head of Grade of another grade (GRADE_SCOPE_MISMATCH)', async () => {
      setSubmission({ id: subId, submittedByUserId: teacherUserId, status: 'SubjectApproved' });
      mockPrisma.section.findUnique.mockResolvedValue({ gradeId: 'grade-10' });
      await expect(
        service.reviewHeadOfGradeMarks({ markSubmissionId: subId, decision: 'Approved' }, gradeHeadUserId),
      ).rejects.toMatchObject({ httpStatus: 403, subCode: 'GRADE_SCOPE_MISMATCH' });
    });

    it('Head of Grade return goes back to the Department Head and keeps marks locked', async () => {
      setSubmission({ id: subId, submittedByUserId: teacherUserId, status: 'SubjectApproved' });
      const result = await service.reviewHeadOfGradeMarks(
        { markSubmissionId: subId, decision: 'Returned', comments: 'Rank inputs missing for two students' },
        gradeHeadUserId,
      );
      expect(result.submission.status).toBe('ReturnedToDeptHead');
      expect(mockPrisma.studentMark.updateMany).not.toHaveBeenCalled();
    });

    it('Department Head can re-review a package returned by the Head of Grade', async () => {
      setSubmission({ id: subId, submittedByUserId: teacherUserId, status: 'ReturnedToDeptHead' });
      const result = await service.reviewDepartmentSubjectMarks(
        { markSubmissionId: subId, decision: 'Approved' },
        deptHeadUserId,
      );
      expect(result.submission.status).toBe('SubjectApproved');
    });

    it('Registrar return requires a reason and only applies to GradeApproved packages', async () => {
      setSubmission({ id: subId, submittedByUserId: teacherUserId, status: 'GradeApproved' });
      await expect(service.registrarReturn(subId, 'registrar-1', 'no')).rejects.toThrow(SmisDomainError);
      const result = await service.registrarReturn(subId, 'registrar-1', 'Section 9A averages look wrong');
      expect(result.submission.status).toBe('ReturnedToDeptHead');
      expect(mockPrisma.markApproval.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ approvalStage: 'Registrar', decision: 'Returned' }) }),
      );
      await expect(service.registrarReturn(subId, 'registrar-1', 'Second return attempt')).rejects.toThrow(SmisDomainError);
    });

    it('a concurrent second review of the same package is rejected', async () => {
      setSubmission({ id: subId, submittedByUserId: teacherUserId, status: 'Submitted' });
      mockPrisma.markSubmission.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.reviewDepartmentSubjectMarks({ markSubmissionId: subId, decision: 'Approved' }, deptHeadUserId),
      ).rejects.toThrow(SmisDomainError);
    });
  });
});
