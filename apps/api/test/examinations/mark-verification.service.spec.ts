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

    mockPrisma = {
      markSubmission: {
        findUnique: vi.fn(),
        update: vi.fn(),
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
      mockPrisma.markSubmission.findUnique.mockResolvedValue({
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
      mockPrisma.markSubmission.findUnique.mockResolvedValue({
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
      mockPrisma.markSubmission.findUnique.mockResolvedValue({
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
      mockPrisma.markSubmission.findUnique.mockResolvedValue({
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
      mockPrisma.markSubmission.findUnique.mockResolvedValue({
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
      mockPrisma.markSubmission.findUnique.mockResolvedValue({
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
});
