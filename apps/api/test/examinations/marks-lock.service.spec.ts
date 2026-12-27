import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MarksLockService } from '../../src/examinations/marks-lock.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { GradeScaleService } from '../../src/examinations/grade-scale.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

describe('MarksLockService (MOD-08, BR-019, PR-05, IC-06, WF-07, EV-06, TC-036, TC-039)', () => {
  let service: MarksLockService;
  let mockPrisma: any;
  let mockAudit: any;
  let mockOutbox: any;
  let gradeScale: GradeScaleService;

  const examId = 'exam-1';
  const gradeId = 'grade-9';
  const publisherUserId = 'registrar-user-1';

  beforeEach(() => {
    mockAudit = {
      log: vi.fn().mockResolvedValue(undefined),
    };

    mockOutbox = {
      emit: vi.fn().mockResolvedValue(undefined),
    };

    gradeScale = new GradeScaleService();

    mockPrisma = {
      examination: {
        findUnique: vi.fn().mockResolvedValue({ id: examId, status: 'Active' }),
      },
      term: { findUnique: vi.fn().mockResolvedValue(null) },
      studentCourseRegistration: { findMany: vi.fn().mockResolvedValue([]) },
      markSubmission: {
        findMany: vi.fn(),
        update: vi.fn(),
      },
      resultPublication: {
        findFirst: vi.fn().mockResolvedValue(null),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockImplementation((args) => ({
          id: 'pub-1',
          ...args.data,
        })),
      },
      publishedResult: {
        create: vi.fn().mockImplementation((args) => ({
          id: 'pub-res-1',
          ...args.data,
        })),
        findMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb) => cb(mockPrisma)),
    };

    service = new MarksLockService(
      mockPrisma as unknown as PrismaService,
      mockAudit as unknown as AuditLogService,
      mockOutbox as unknown as OutboxService,
      gradeScale,
    );
  });

  describe('publishExaminationResults', () => {
    it('should create immutable published results, version header, and emit results.published event (EV-06)', async () => {
      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          sectionId: 'sec-9a',
          subjectId: 'math-1',
          status: 'GradeApproved',
          markSubmissionLines: [
            {
              studentEnrollmentId: 'enr-1',
              totalWeightedScore: new Prisma.Decimal(88),
              componentBreakdown: { midterm: 40, final: 48 },
            },
          ],
        },
      ]);

      const result = await service.publishExaminationResults(
        {
          examinationId: examId,
          gradeId,
        },
        publisherUserId,
      );

      expect(result.publishedCount).toBe(1);
      expect(result.publication.versionNo).toBe(1);
      expect(result.publication.isCurrent).toBe(true);
      expect(mockPrisma.publishedResult.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            studentEnrollmentId: 'enr-1',
            letterGrade: null,
          }),
        }),
      );
      expect(mockOutbox.emit).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'results.published',
          aggregateType: 'result_publication',
        }),
        expect.anything(),
      );
      expect(mockAudit.log).toHaveBeenCalled();
    });

    it('should block publication when any submission is incomplete (APPROVALS_INCOMPLETE, TC-039)', async () => {
      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          sectionId: 'sec-9a',
          subjectId: 'math-1',
          status: 'GradeApproved',
          markSubmissionLines: [],
        },
        {
          id: 'sub-2',
          sectionId: 'sec-9a',
          subjectId: 'eng-1',
          status: 'SubjectApproved', // Not yet GradeApproved!
          markSubmissionLines: [],
        },
      ]);

      await expect(
        service.publishExaminationResults(
          {
            examinationId: examId,
            gradeId,
          },
          publisherUserId,
        ),
      ).rejects.toThrow(SmisDomainError);
    });

    it('should increment versionNo when previous publication exists (PR-05)', async () => {
      mockPrisma.resultPublication.findFirst.mockResolvedValue({
        id: 'pub-prev',
        versionNo: 2,
      });

      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          sectionId: 'sec-9a',
          subjectId: 'math-1',
          status: 'GradeApproved',
          markSubmissionLines: [
            {
              studentEnrollmentId: 'enr-1',
              totalWeightedScore: new Prisma.Decimal(92),
              componentBreakdown: {},
            },
          ],
        },
      ]);

      const result = await service.publishExaminationResults(
        {
          examinationId: examId,
          gradeId,
        },
        publisherUserId,
      );

      expect(result.publication.versionNo).toBe(3);
      expect(mockPrisma.resultPublication.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { isCurrent: false },
        }),
      );
    });
  });

  describe('publication completeness against course registrations (BR-019)', () => {
    it('ignores superseded submission versions returned earlier (newest version per package counts)', async () => {
      // findMany is ordered newest first.
      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-v2',
          sectionId: 'sec-9a',
          subjectId: 'math-1',
          status: 'GradeApproved',
          markSubmissionLines: [
            { studentEnrollmentId: 'enr-1', totalWeightedScore: new Prisma.Decimal(75), componentBreakdown: {} },
          ],
        },
        { id: 'sub-v1', sectionId: 'sec-9a', subjectId: 'math-1', status: 'ReturnedToTeacher', markSubmissionLines: [] },
      ]);
      const result = await service.publishExaminationResults({ examinationId: examId, gradeId }, publisherUserId);
      expect(result.publishedCount).toBe(1);
    });

    it('blocks publication when a registered course package has no submission at all', async () => {
      mockPrisma.studentCourseRegistration.findMany.mockResolvedValue([
        { sectionId: 'sec-9a', subjectId: 'math-1' },
        { sectionId: 'sec-9a', subjectId: 'bio-1' },
      ]);
      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-1',
          sectionId: 'sec-9a',
          subjectId: 'math-1',
          status: 'GradeApproved',
          markSubmissionLines: [],
        },
      ]);
      await expect(
        service.publishExaminationResults({ examinationId: examId, gradeId }, publisherUserId),
      ).rejects.toThrow(/APPROVALS_INCOMPLETE/);
      expect(mockPrisma.resultPublication.create).not.toHaveBeenCalled();
    });

    it('rejects a grade that does not match the examination', async () => {
      mockPrisma.examination.findUnique.mockResolvedValue({ id: examId, status: 'Active', gradeId: 'grade-10' });
      await expect(
        service.publishExaminationResults({ examinationId: examId, gradeId }, publisherUserId),
      ).rejects.toThrow(SmisDomainError);
    });

    it('excludes admissionSemester >= 2 and TransferHistorical Semester 1 registrations from package counts and completeness checks', async () => {
      mockPrisma.academicYear = {
        findFirst: vi.fn().mockResolvedValue({ id: 'ay-1' }),
        findUnique: vi.fn().mockResolvedValue({ name: '2026/2027', code: '2026-2027' }),
      };
      mockPrisma.examination.findMany = vi.fn().mockResolvedValue([
        { id: examId, name: 'S1 Final', status: 'Active', gradeId, termId: 't1' },
      ]);
      mockPrisma.term.findUnique.mockResolvedValue({ id: 't1', name: 'Semester 1', sequenceNo: 1 });
      mockPrisma.term.findMany = vi.fn().mockResolvedValue([{ id: 't1', name: 'Semester 1', sequenceNo: 1 }]);
      mockPrisma.grade = { findMany: vi.fn().mockResolvedValue([{ id: gradeId, name: 'Grade 9' }]) };
      mockPrisma.section = { findMany: vi.fn().mockResolvedValue([{ id: 'sec-9a', name: 'Section A', gradeId }]) };
      mockPrisma.subject = { findMany: vi.fn().mockResolvedValue([{ id: 'math-1', name: 'Mathematics', code: 'MATH9' }]) };
      mockPrisma.markApproval = { ...mockPrisma.markApproval, findMany: vi.fn().mockResolvedValue([]) };
      mockPrisma.studentEnrollment = { ...mockPrisma.studentEnrollment, findMany: vi.fn().mockResolvedValue([{ id: 'enr-tx' }]) }; // joined in the second semester
      mockPrisma.resultPublication.findMany = vi.fn().mockResolvedValue([]);
      mockPrisma.$queryRaw = vi.fn().mockResolvedValue([{ id: 't-math', name: 'Yordanos Akele' }]);
      mockPrisma.studentAcademicRecord = {
        findMany: vi.fn().mockResolvedValue([
          {
            studentId: 'stu-s1-hist',
            academicYearId: 'ay-1',
            academicYear: '2026-2027',
            gradeId,
            grade: 'Grade 9',
            semester: 'Semester 1',
            subjectsJson: [{ subjectId: 'math-1', subjectName: 'Mathematics', score: 80, maxMarks: 100 }],
          },
        ]),
      };
      mockPrisma.markSubmission.findMany.mockResolvedValue([
        {
          id: 'sub-math',
          examinationId: examId,
          sectionId: 'sec-9a',
          subjectId: 'math-1',
          status: 'GradeApproved',
          submittedAt: new Date(),
          submittedByUserId: 't-math',
          _count: { markSubmissionLines: 1 },
          markApprovals: [],
        },
      ]);
      // The database sends the ordinary students as one total and the ones needing a closer look one by one.
      const row = { gradeId, sectionId: 'sec-9a', subjectId: 'math-1', semester: 'Semester 1', count: 1 };
      mockPrisma.$queryRaw = vi.fn(async (sql: TemplateStringsArray) =>
        sql.join('').includes('course_registration')
          ? [
              { ...row, studentEnrollmentId: null, studentId: null },
              { ...row, studentEnrollmentId: 'enr-tx', studentId: 'stu-tx' },
              { ...row, studentEnrollmentId: 'enr-hist', studentId: 'stu-s1-hist' },
            ]
          : [],
      );

      const pkgs = await service.listPublicationPackages({ academicYearId: 'ay-1', examinationId: examId });
      const line = pkgs.examinations[0]!.sections[0]!.subjects[0]!;
      expect(line.registeredStudents).toBe(1);
      expect(pkgs.examinations[0]!.sections[0]!.readyToPublish).toBe(true);
    });
  });

  describe('getStudentPublishedResults', () => {
    it('should query only isCurrent: true publications for student enrollment', async () => {
      mockPrisma.publishedResult.findMany.mockResolvedValue([
        { id: 'res-1', letterGrade: 'A', finalScore: new Prisma.Decimal(90) },
      ]);

      const results = await service.getStudentPublishedResults('enr-1');

      expect(results).toHaveLength(1);
      expect(mockPrisma.publishedResult.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            studentEnrollmentId: 'enr-1',
            resultPublication: { isCurrent: true },
          }),
        }),
      );
    });
  });
});
