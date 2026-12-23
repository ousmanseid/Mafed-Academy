import { describe, it, expect, vi, beforeEach } from 'vitest';
import { openEntryWindowsFor } from '../helpers/open-entry-windows.js';

// The Registrar has opened every mark-entry period for these happy-path tests.
vi.mock('../../src/examinations/assessment-entry-windows.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/examinations/assessment-entry-windows.js')>()),
  loadEntryWindows: async (_db: unknown, ids: string[]) => openEntryWindowsFor(ids),
}));
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import {
  AssessmentWeightingService,
  describeStructureProblem,
} from '../../src/examinations/assessment-weighting.service.js';
import { SmisDomainError } from '@mafed/shared';
import { Prisma } from '@prisma/client';

/** Stage 2: one-call gradebook save, blanks = not entered, named errors, open-exam rule, set-up rules. */
describe('Gradebook bulk marks (teacher mark entry)', () => {
  const examId = 'exam-1';
  const sectionId = 'sec-1';
  const subjectId = 'sub-1';
  const TEST = 'c-test';
  const ASSIGN = 'c-assign';
  const FINAL = 'c-final';
  let prisma: any;
  let audit: any;
  let assigned: any;
  let weighting: any;
  let service: MarkEntryService;
  let exam: any;

  const names: Record<string, string> = { 'enr-1': 'Abebe Kebede', 'enr-2': 'Sara Ali', 'enr-x': 'Outsider One' };

  beforeEach(() => {
    exam = { id: examId, name: 'Semester 1 Final', academicYearId: 'ay-1', gradeId: 'g9', termId: 't1', status: 'Active' };
    audit = { log: vi.fn().mockResolvedValue(undefined) };
    assigned = { isTeacherAssigned: vi.fn().mockResolvedValue(true) };
    weighting = { validateSubjectWeighting: vi.fn().mockResolvedValue({ isValid: true, totalWeight: 100, problem: null }) };
    prisma = {
      examination: { findUnique: vi.fn(async () => exam) },
      section: { findUnique: vi.fn().mockResolvedValue({ id: sectionId, academicYearId: 'ay-1', gradeId: 'g9' }) },
      term: { findUnique: vi.fn().mockResolvedValue({ name: 'Semester 1', sequenceNo: 1, academicYearId: 'ay-1' }) },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue([
          { id: TEST, name: 'Test', maxScore: new Prisma.Decimal(20), weightPercent: new Prisma.Decimal(20) },
          { id: ASSIGN, name: 'Assignment', maxScore: new Prisma.Decimal(20), weightPercent: new Prisma.Decimal(20) },
          { id: FINAL, name: 'Final Examination', maxScore: new Prisma.Decimal(60), weightPercent: new Prisma.Decimal(60) },
        ]),
      },
      markSubmission: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn(), update: vi.fn() },
      studentMark: { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn() },
      studentEnrollment: {
        findMany: vi.fn(async ({ where, select }: any) => {
          const ids: string[] = where.id?.in ?? ['enr-1', 'enr-2'];
          if (select?.student) {
            return ids.map((id) => ({
              id,
              student: { studentCode: `MAF-${id}`, person: { firstName: names[id]!.split(' ')[0], lastName: names[id]!.split(' ')[1] } },
            }));
          }
          // Registered in the course: enr-1 and enr-2 only.
          return ids.filter((id) => id !== 'enr-x').map((id) => ({ id }));
        }),
      },
      $executeRaw: vi.fn().mockResolvedValue(2),
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    service = new MarkEntryService(prisma, audit, { emit: vi.fn() } as any, assigned, weighting);
  });

  const save = (entries: any[]) =>
    service.saveDraftMarksBulk({ examinationId: examId, sectionId, subjectId, employeeId: 'emp-1', entries }, 'user-1');

  it('saves every component in one transaction and clears blank cells instead of storing 0', async () => {
    // 1st raw call: the sheet's advisory lock; then the upsert (2 rows) and the blank-cell delete (1 row).
    prisma.$executeRaw.mockResolvedValueOnce(1).mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    const out = await save([
      { studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 18 },
      { studentEnrollmentId: 'enr-1', assessmentComponentId: FINAL, rawScore: 52.5 },
      { studentEnrollmentId: 'enr-2', assessmentComponentId: ASSIGN, rawScore: null },
    ]);
    expect(out).toEqual({ saved: 2, cleared: 1, students: 2 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const [lockSql, upsertSql, deleteSql] = prisma.$executeRaw.mock.calls.map((c: any[]) => c[0].join('?'));
    expect(lockSql).toContain('pg_advisory_xact_lock');
    expect(upsertSql).toContain('ON CONFLICT (assessment_component_id, student_enrollment_id)');
    expect(deleteSql).toContain("m.status = 'Draft'");
    // The scores sent are exactly the entered ones (no 0 for the blank cell).
    expect(prisma.$executeRaw.mock.calls[1]).toContainEqual([18, 52.5]);
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'DRAFT_MARKS_SAVED' }), prisma);
  });

  it('rejects out-of-range marks naming the student, and saves nothing', async () => {
    await expect(
      save([
        { studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 25 },
        { studentEnrollmentId: 'enr-2', assessmentComponentId: FINAL, rawScore: 40 },
      ]),
    ).rejects.toThrow(/Abebe Kebede \(MAF-enr-1\) — Test 25 \(max 20\)/);
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('refuses students who are not registered in the course, by name', async () => {
    await expect(save([{ studentEnrollmentId: 'enr-x', assessmentComponentId: TEST, rawScore: 10 }])).rejects.toThrow(
      /Not registered in this course for Semester 1 in this section: Outsider One/,
    );
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('refuses a mark for an assessment of another subject or examination, and duplicate cells', async () => {
    await expect(save([{ studentEnrollmentId: 'enr-1', assessmentComponentId: 'c-other', rawScore: 1 }])).rejects.toThrow(
      /not set up for this subject/,
    );
    await expect(
      save([
        { studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 1 },
        { studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 2 },
      ]),
    ).rejects.toThrow(/only one mark per assessment/);
  });

  it('refuses a teacher who is not assigned to the class and subject', async () => {
    assigned.isTeacherAssigned.mockResolvedValue(false);
    await expect(save([{ studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 1 }])).rejects.toBeInstanceOf(
      SmisDomainError,
    );
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('accepts marks only while the Registrar has the examination open', async () => {
    for (const status of ['Draft', 'Completed', 'Closed']) {
      exam = { ...exam, status };
      await expect(save([{ studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 1 }])).rejects.toMatchObject({
        subCode: 'EXAM_NOT_OPEN',
      });
    }
  });

  it('is locked once the sheet is with a reviewer', async () => {
    prisma.markSubmission.findFirst.mockResolvedValue({ status: 'Submitted' });
    await expect(save([{ studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 1 }])).rejects.toMatchObject({
      subCode: 'MARKS_LOCKED',
    });
    prisma.markSubmission.findFirst.mockResolvedValue({ status: 'ReturnedToTeacher' });
    await expect(save([{ studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: 1 }])).resolves.toBeTruthy();
  });

  it('on submit, lists every student with missing marks by name', async () => {
    prisma.studentMark.findMany.mockResolvedValue([
      { id: 'm1', studentEnrollmentId: 'enr-1', assessmentComponentId: TEST, rawScore: new Prisma.Decimal(18) },
      { id: 'm2', studentEnrollmentId: 'enr-1', assessmentComponentId: ASSIGN, rawScore: new Prisma.Decimal(18) },
    ]);
    await expect(
      service.submitMarksForReview({ examinationId: examId, sectionId, subjectId, employeeId: 'emp-1' }, 'user-1'),
    ).rejects.toThrow(/Marks are missing for 2 students: Abebe Kebede \(MAF-enr-1\): Final Examination; Sara Ali/);
  });
});

describe('Assessment set-up: Final 60, Test and Assignment share 40', () => {
  let prisma: any;
  let existing: any[];
  let service: AssessmentWeightingService;

  beforeEach(() => {
    existing = [];
    prisma = {
      examination: { findUnique: vi.fn().mockResolvedValue({ id: 'e', status: 'Active', academicYearId: 'y', gradeId: 'g' }) },
      subject: { findUnique: vi.fn().mockResolvedValue({ id: 's', name: 'Mathematics' }) },
      curriculum: { count: vi.fn().mockResolvedValue(1) },
      markSubmission: { count: vi.fn().mockResolvedValue(0) },
      assessmentComponent: { findMany: vi.fn(async () => existing), create: vi.fn(async ({ data }: any) => ({ id: 'new', ...data })) },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    service = new AssessmentWeightingService(prisma, { log: vi.fn() } as any);
  });

  const add = (name: string, maxScore: number) =>
    service.createComponent({ examinationId: 'e', subjectId: 's', name, maxScore }, 'u');
  const comp = (name: string, max: number) => ({ name, maxScore: new Prisma.Decimal(max), weightPercent: new Prisma.Decimal(max) });

  it('lets the school choose the split of 40 (e.g. 15 + 25) and requires the second to complete it', async () => {
    await expect(add('Test', 15)).resolves.toBeTruthy();
    existing = [comp('Test', 15)];
    await expect(add('Assignment', 20)).rejects.toMatchObject({ subCode: 'ASSESSMENT_SHARE_INCOMPLETE' });
    await expect(add('Assignment', 30)).rejects.toMatchObject({ subCode: 'ASSESSMENT_SHARE_EXCEEDED' });
    await expect(add('Assignment', 25)).resolves.toBeTruthy();
  });

  it('never allows Test + Assignment above 40 (the old 40 + 40 set-up that could never be submitted)', async () => {
    existing = [comp('Test', 40)];
    await expect(add('Assignment', 40)).rejects.toMatchObject({ subCode: 'ASSESSMENT_SHARE_EXCEEDED' });
  });

  it('explains an incomplete set-up in words', () => {
    expect(describeStructureProblem([])).toMatch(/No assessments are set up/);
    expect(describeStructureProblem([comp('Assignment', 10), comp('Final Examination', 60)])).toBe(
      'Test is not set up. Assignment 10 + Final Examination 60 = 70 of 100 marks; Test and Assignment must total 40. The Registrar or the Department Head sets up the assessments.',
    );
  });

  it('asserts Department Head component scope via appointmentType (never role)', async () => {
    const findFirst = vi.fn().mockResolvedValue({ departmentId: 'dept-math' });
    prisma.appointment = { findFirst };
    prisma.subject = { findUnique: vi.fn().mockResolvedValue({ departmentId: 'dept-math' }) };

    await expect(service.assertDepartmentHeadComponentScope('user-dh', 'sub-math')).resolves.toBe('dept-math');
    const args = findFirst.mock.calls[0]?.[0];
    expect(args.where.appointmentType).toBe('DepartmentHead');
    expect(args.where.role).toBeUndefined();
  });
});
