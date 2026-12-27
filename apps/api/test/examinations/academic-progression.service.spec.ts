import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ActorCode, SmisDomainError } from '@mafed/shared';
import { evaluateAnnualProgressionRule } from '../../src/examinations/academic-calculation.js';

vi.mock('../../src/finance/enrollment-billing.js', () => ({
  billEnrollmentAfterCommit: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../src/common/sync-epoch.js', () => ({
  bumpSyncEpoch: vi.fn(),
}));

import { AcademicProgressionService } from '../../src/examinations/academic-progression.service.js';

const UUID = {
  yr26: '11111111-1111-4111-8111-111111111126',
  yr27: '11111111-1111-4111-8111-111111111127',
  g9: '22222222-2222-4222-8222-222222222209',
  g10: '22222222-2222-4222-8222-222222222210',
  g12: '22222222-2222-4222-8222-222222222212',
  sec9A: '33333333-3333-4333-8333-333333333391',
  sec10A: '33333333-3333-4333-8333-333333333301',
  sec9A27: '33333333-3333-4333-8333-333333333392',
  math: '44444444-4444-4444-8444-444444444401',
  eng: '44444444-4444-4444-8444-444444444402',
  phys: '44444444-4444-4444-8444-444444444403',
  term1: '55555555-5555-4555-8555-555555555501',
  term2: '55555555-5555-4555-8555-555555555502',
  exam1: '66666666-6666-4666-8666-666666666601',
  exam2: '66666666-6666-4666-8666-666666666602',
  pub1: '77777777-7777-4777-8777-777777777701',
  pub2: '77777777-7777-4777-8777-777777777702',
  stPass: '88888888-8888-4888-8888-888888888801',
  stFailMath: '88888888-8888-4888-8888-888888888802',
  stPending: '88888888-8888-4888-8888-888888888803',
  stTransfer: '88888888-8888-4888-8888-888888888804',
  enrPass: '99999999-9999-4999-8999-999999999901',
  enrFailMath: '99999999-9999-4999-8999-999999999902',
  enrPending: '99999999-9999-4999-8999-999999999903',
  enrTransfer: '99999999-9999-4999-8999-999999999904',
  registrarUser: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
  directorUser: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  studentPassUser: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11',
  guardianUser: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa12',
};

describe('Annual Pass/Fail Rules (Grades 9-12)', () => {
  const buildSubjects = (mathAvg: number, engAvg: number, otherAvg: number) => [
    {
      subjectId: UUID.math,
      code: 'MATH',
      name: 'Mathematics',
      semester1: mathAvg,
      semester2: mathAvg,
      semester1Registered: true,
      semester2Registered: true,
    },
    {
      subjectId: UUID.eng,
      code: 'ENG',
      name: 'English',
      semester1: engAvg,
      semester2: engAvg,
      semester1Registered: true,
      semester2Registered: true,
    },
    {
      subjectId: UUID.phys,
      code: 'PHYS',
      name: 'Physics',
      semester1: otherAvg,
      semester2: otherAvg,
      semester1Registered: true,
      semester2Registered: true,
    },
  ];

  it('enforces all 5 pass/fail truth-table combinations cleanly', () => {
    // 1. 65% Math, 70% Eng, 65% Overall -> Pass (other = 60% => (65+70+60)/3 = 65)
    const c1 = evaluateAnnualProgressionRule({ subjects: buildSubjects(65, 70, 60) });
    expect(c1.decisionOutcome).toBe('Pass');
    expect(c1.mathPassed).toBe(true);
    expect(c1.overallAnnualAverage).toBe(65);
    expect(c1.overallPassed).toBe(true);

    // 2. 45% Math, 65% Eng, 60% Overall -> Fail (other = 70% => (45+65+70)/3 = 60)
    const c2 = evaluateAnnualProgressionRule({ subjects: buildSubjects(45, 65, 70) });
    expect(c2.decisionOutcome).toBe('Fail');
    expect(c2.mathPassed).toBe(false);
    expect(c2.overallAnnualAverage).toBe(60);
    expect(c2.overallPassed).toBe(true);

    // 3. 65% Math, 45% Eng, 60% Overall -> Pass (English is not a promotion requirement)
    const c3 = evaluateAnnualProgressionRule({ subjects: buildSubjects(65, 45, 70) });
    expect(c3.decisionOutcome).toBe('Pass');
    expect(c3.mathPassed).toBe(true);
    expect(c3.overallAnnualAverage).toBe(60);
    expect(c3.overallPassed).toBe(true);

    // 4. 65% Math, 70% Eng, 45% Overall -> Fail (other = 0% => (65+70+0)/3 = 45)
    const c4 = evaluateAnnualProgressionRule({ subjects: buildSubjects(65, 70, 0) });
    expect(c4.decisionOutcome).toBe('Fail');
    expect(c4.mathPassed).toBe(true);
    expect(c4.overallAnnualAverage).toBe(45);
    expect(c4.overallPassed).toBe(false);

    // 5. Exactly 50% is not above 50% -> Fail
    const c5 = evaluateAnnualProgressionRule({ subjects: buildSubjects(50, 50, 50) });
    expect(c5.decisionOutcome).toBe('Fail');
    expect(c5.mathPassed).toBe(false);
    expect(c5.overallPassed).toBe(false);

    // 6. English completely absent (e.g., Grade 9 with Math + Physics only) -> still Pass when Math and Overall are above 50%
    const c6 = evaluateAnnualProgressionRule({
      subjects: [
        {
          subjectId: UUID.math,
          code: 'MATH',
          name: 'Mathematics',
          semester1: 90,
          semester2: 88,
          semester1Registered: true,
          semester2Registered: true,
        },
        {
          subjectId: UUID.phys,
          code: 'PHYS',
          name: 'Physics',
          semester1: 85,
          semester2: 87,
          semester1Registered: true,
          semester2Registered: true,
        },
      ],
    });
    expect(c6.complete).toBe(true);
    expect(c6.decisionOutcome).toBe('Pass');
    expect(c6.mathPassed).toBe(true);
    expect(c6.overallPassed).toBe(true);

    // 7. Mathematics missing completely -> stays Pending
    const c7 = evaluateAnnualProgressionRule({
      subjects: [
        {
          subjectId: UUID.phys,
          code: 'PHYS',
          name: 'Physics',
          semester1: 90,
          semester2: 90,
          semester1Registered: true,
          semester2Registered: true,
        },
      ],
    });
    expect(c7.complete).toBe(false);
    expect(c7.decisionOutcome).toBe('Pending');
    expect(c7.blockingReasons.some((r) => r.includes('Mathematics'))).toBe(true);
  });

  const course = (code: string, name: string, semester1: number | null, semester2: number | null, previous = false) => ({
    subjectId: code, code, name, semester1, semester2,
    semester1Registered: semester1 !== null, semester2Registered: semester2 !== null,
    originS1: previous ? ('previous_school' as const) : ('mafed' as const), originS2: 'mafed' as const,
  });

  it.each([
    [70, 75, 'Pass'], [45, 80, 'Fail'], [80, 45, 'Fail'], [50, 75, 'Fail'], [75, 50, 'Fail'], [50.01, 50.01, 'Pass'],
  ])('Mathematics %d and overall %d -> %s', (math, overall, outcome) => {
    const other = overall * 2 - math; // two courses: their mean is the overall average
    const out = evaluateAnnualProgressionRule({ subjects: [course('MATH', 'Mathematics', math, math), course('ENG', 'English', other, other)], subjectPassMark: 40 });
    expect(out).toMatchObject({ complete: true, mathAnnualAverage: math, overallAnnualAverage: overall, decisionOutcome: outcome });
  });

  it('averages both semesters of a transferred student, previous school included', () => {
    const subjects = [course('MATH', 'Mathematics', 77, 92, true), course('PHYS', 'Physics', 75, 84.5, true)];
    const out = evaluateAnnualProgressionRule({ subjects, joinedInSemester2: true });
    expect(out.details.map((d) => d.effectiveAnnualAverage)).toEqual([84.5, 79.75]);
    expect(out).toMatchObject({ overallAnnualAverage: 82.13, decisionOutcome: 'Pass' });
  });

  it('has no annual result while the previous school marks are missing', () => {
    const none = evaluateAnnualProgressionRule({ subjects: [course('MATH', 'Mathematics', null, 92), course('PHYS', 'Physics', null, 84.5)], joinedInSemester2: true });
    expect(none).toMatchObject({ decisionOutcome: 'Pending', mathAnnualAverage: null, overallAnnualAverage: null });
    expect(none.blockingReasons).toEqual(['Semester 1 marks from the previous school are not entered yet.']);
    const noMath = evaluateAnnualProgressionRule({ subjects: [course('MATH', 'Mathematics', null, 92), course('PHYS', 'Physics', 75, 84.5, true)], joinedInSemester2: true });
    expect(noMath.decisionOutcome).toBe('Pending');
    expect(noMath.blockingReasons).toEqual([expect.stringContaining('Mathematics')]);
  });

  it('never treats missing semester marks as zero and stays Pending until complete', () => {
    const out = evaluateAnnualProgressionRule({
      subjects: [
        {
          subjectId: UUID.math,
          code: 'MATH',
          name: 'Mathematics',
          semester1: 80,
          semester2: null,
          semester1Registered: true,
          semester2Registered: true,
        },
        {
          subjectId: UUID.eng,
          code: 'ENG',
          name: 'English',
          semester1: 75,
          semester2: 80,
          semester1Registered: true,
          semester2Registered: true,
        },
      ],
    });
    expect(out.complete).toBe(false);
    expect(out.decisionOutcome).toBe('Pending');
    expect(out.blockingReasons.some((r) => r.includes('Mathematics'))).toBe(true);
  });
});

function createProgressionTestHarness() {
  let seq = 1;
  const nextId = () => {
    const n = String(seq++).padStart(12, '0');
    return `bbbbbbbb-bbbb-4bbb-8bbb-${n}`;
  };

  const state = {
    systemConfigs: [
      { key: 'PASSING_SCORE_PERCENTAGE', valueJson: { value: 50 } },
      {
        key: 'academics.supplementary_policy',
        valueJson: {
          configured: false,
          passingMark: null,
          maxAttempts: 1,
          maxFailedSubjectsAllowed: 3,
          scoreCalculationRule: 'REPLACE_ANNUAL',
          notes: '',
        },
      },
    ] as Array<{ key: string; valueJson: any }>,
    academicYears: [
      { id: UUID.yr26, code: '2026-27', name: '2026/2027', status: 'Active', isCurrent: true, startDate: new Date('2026-09-01') },
      { id: UUID.yr27, code: '2027-28', name: '2027/2028', status: 'Upcoming', isCurrent: false, startDate: new Date('2027-09-01') },
    ],
    grades: [
      { id: UUID.g9, name: 'Grade 9', gradeNumber: 9, requiresStream: false, isActive: true },
      { id: UUID.g10, name: 'Grade 10', gradeNumber: 10, requiresStream: false, isActive: true },
      { id: UUID.g12, name: 'Grade 12', gradeNumber: 12, requiresStream: false, isActive: true },
    ],
    sections: [
      { id: UUID.sec9A, academicYearId: UUID.yr26, gradeId: UUID.g9, name: 'A', capacity: 40, streamId: null, isActive: true },
      { id: UUID.sec10A, academicYearId: UUID.yr27, gradeId: UUID.g10, name: 'A', capacity: 40, streamId: null, isActive: true },
      { id: UUID.sec9A27, academicYearId: UUID.yr27, gradeId: UUID.g9, name: 'A', capacity: 40, streamId: null, isActive: true },
    ],
    subjects: new Map([
      [UUID.math, { id: UUID.math, code: 'MATH', name: 'Mathematics' }],
      [UUID.eng, { id: UUID.eng, code: 'ENG', name: 'English' }],
      [UUID.phys, { id: UUID.phys, code: 'PHYS', name: 'Physics' }],
    ]),
    terms: [
      { id: UUID.term1, academicYearId: UUID.yr26, name: 'Semester 1', sequenceNo: 1 },
      { id: UUID.term2, academicYearId: UUID.yr26, name: 'Semester 2', sequenceNo: 2 },
    ],
    publications: [
      {
        id: UUID.pub1,
        isCurrent: true,
        gradeId: UUID.g9,
        examinationId: UUID.exam1,
        versionNo: 1,
        publishedAt: new Date('2027-01-20'),
        examination: { id: UUID.exam1, name: 'Semester 1 Final', termId: UUID.term1, academicYearId: UUID.yr26 },
      },
      {
        id: UUID.pub2,
        isCurrent: true,
        gradeId: UUID.g9,
        examinationId: UUID.exam2,
        versionNo: 1,
        publishedAt: new Date('2027-06-20'),
        examination: { id: UUID.exam2, name: 'Semester 2 Final', termId: UUID.term2, academicYearId: UUID.yr26 },
      },
    ],
    students: [
      {
        id: UUID.stPass,
        studentCode: 'MAFED/2026/0001',
        currentLifecycleStatus: 'Active',
        userId: UUID.studentPassUser,
        person: { firstName: 'Anwar', middleName: 'M.', lastName: 'Seid', primaryEmail: 'anwar@mafed.edu' },
      },
      {
        id: UUID.stFailMath,
        studentCode: 'MAFED/2026/0002',
        currentLifecycleStatus: 'Active',
        userId: 'other-student-user',
        person: { firstName: 'Bereket', middleName: null, lastName: 'T.', primaryEmail: 'bereket@mafed.edu' },
      },
      {
        id: UUID.stPending,
        studentCode: 'MAFED/2026/0003',
        currentLifecycleStatus: 'Active',
        userId: 'pending-user',
        person: { firstName: 'Hermela', middleName: null, lastName: 'A.', primaryEmail: 'hermela@mafed.edu' },
      },
      {
        id: UUID.stTransfer,
        studentCode: 'MAFED/2026/0004',
        currentLifecycleStatus: 'Active',
        userId: 'transfer-user',
        person: { firstName: 'Nahu', middleName: null, lastName: 'Senay', primaryEmail: 'nahu@mafed.edu' },
      },
    ],
    enrollments: [
      { id: UUID.enrPass, studentId: UUID.stPass, academicYearId: UUID.yr26, gradeId: UUID.g9, sectionId: UUID.sec9A, streamId: null, pathway: 'New', admissionSemester: 1, status: 'Active', enrolledAt: new Date('2026-09-01') },
      { id: UUID.enrFailMath, studentId: UUID.stFailMath, academicYearId: UUID.yr26, gradeId: UUID.g9, sectionId: UUID.sec9A, streamId: null, pathway: 'New', admissionSemester: 1, status: 'Active', enrolledAt: new Date('2026-09-01') },
      { id: UUID.enrPending, studentId: UUID.stPending, academicYearId: UUID.yr26, gradeId: UUID.g9, sectionId: UUID.sec9A, streamId: null, pathway: 'New', admissionSemester: 1, status: 'Active', enrolledAt: new Date('2026-09-01') },
      { id: UUID.enrTransfer, studentId: UUID.stTransfer, academicYearId: UUID.yr26, gradeId: UUID.g9, sectionId: UUID.sec9A, streamId: null, pathway: 'Transfer', admissionSemester: 2, status: 'Active', enrolledAt: new Date('2027-02-01') },
    ] as any[],
    courseRegs: [
      // Passed student: Math 65/65, Eng 70/70, Phys 60/60
      ...[UUID.math, UUID.eng, UUID.phys].flatMap((sub) => [
        { studentEnrollmentId: UUID.enrPass, subjectId: sub, semester: 'Semester 1', maxMarks: 100, status: 'Registered' },
        { studentEnrollmentId: UUID.enrPass, subjectId: sub, semester: 'Semester 2', maxMarks: 100, status: 'Registered' },
        { studentEnrollmentId: UUID.enrFailMath, subjectId: sub, semester: 'Semester 1', maxMarks: 100, status: 'Registered' },
        { studentEnrollmentId: UUID.enrFailMath, subjectId: sub, semester: 'Semester 2', maxMarks: 100, status: 'Registered' },
        { studentEnrollmentId: UUID.enrPending, subjectId: sub, semester: 'Semester 1', maxMarks: 100, status: 'Registered' },
        { studentEnrollmentId: UUID.enrPending, subjectId: sub, semester: 'Semester 2', maxMarks: 100, status: 'Registered' },
        { studentEnrollmentId: UUID.enrTransfer, subjectId: sub, semester: 'Semester 2', maxMarks: 100, status: 'Registered' },
      ]),
    ] as any[],
    publishedResults: [
      // Passed student
      { studentEnrollmentId: UUID.enrPass, subjectId: UUID.math, resultPublicationId: UUID.pub1, finalScore: 65, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: UUID.enrPass, subjectId: UUID.math, resultPublicationId: UUID.pub2, finalScore: 65, publishedAt: new Date('2027-06-20') },
      { studentEnrollmentId: UUID.enrPass, subjectId: UUID.eng, resultPublicationId: UUID.pub1, finalScore: 70, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: UUID.enrPass, subjectId: UUID.eng, resultPublicationId: UUID.pub2, finalScore: 70, publishedAt: new Date('2027-06-20') },
      { studentEnrollmentId: UUID.enrPass, subjectId: UUID.phys, resultPublicationId: UUID.pub1, finalScore: 60, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: UUID.enrPass, subjectId: UUID.phys, resultPublicationId: UUID.pub2, finalScore: 60, publishedAt: new Date('2027-06-20') },
      // Failed Math student (Math 45/45=45 < 50, Eng 65, Phys 70 -> overall 60 but Math failed!)
      { studentEnrollmentId: UUID.enrFailMath, subjectId: UUID.math, resultPublicationId: UUID.pub1, finalScore: 45, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: UUID.enrFailMath, subjectId: UUID.math, resultPublicationId: UUID.pub2, finalScore: 45, publishedAt: new Date('2027-06-20') },
      { studentEnrollmentId: UUID.enrFailMath, subjectId: UUID.eng, resultPublicationId: UUID.pub1, finalScore: 65, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: UUID.enrFailMath, subjectId: UUID.eng, resultPublicationId: UUID.pub2, finalScore: 65, publishedAt: new Date('2027-06-20') },
      { studentEnrollmentId: UUID.enrFailMath, subjectId: UUID.phys, resultPublicationId: UUID.pub1, finalScore: 70, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: UUID.enrFailMath, subjectId: UUID.phys, resultPublicationId: UUID.pub2, finalScore: 70, publishedAt: new Date('2027-06-20') },
      // Pending student (only S1 published)
      { studentEnrollmentId: UUID.enrPending, subjectId: UUID.math, resultPublicationId: UUID.pub1, finalScore: 80, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: UUID.enrPending, subjectId: UUID.eng, resultPublicationId: UUID.pub1, finalScore: 80, publishedAt: new Date('2027-01-20') },
      // Transfer student admitted in Semester 2 (MAFED S2 marks)
      { studentEnrollmentId: UUID.enrTransfer, subjectId: UUID.math, resultPublicationId: UUID.pub2, finalScore: 70, publishedAt: new Date('2027-06-20') },
      { studentEnrollmentId: UUID.enrTransfer, subjectId: UUID.eng, resultPublicationId: UUID.pub2, finalScore: 70, publishedAt: new Date('2027-06-20') },
      { studentEnrollmentId: UUID.enrTransfer, subjectId: UUID.phys, resultPublicationId: UUID.pub2, finalScore: 70, publishedAt: new Date('2027-06-20') },
    ],
    externalRecords: [
      // Verified previous-school S1 marks for Transfer student
      {
        studentId: UUID.stTransfer,
        academicYearId: UUID.yr26,
        academicYear: '2026/2027',
        gradeId: UUID.g9,
        grade: 'Grade 9',
        semester: 'Semester 1',
        sourceType: 'TransferHistorical',
        subjectsJson: [
          { subjectId: UUID.math, subjectName: 'Mathematics', score: 60, maxMarks: 100 },
          { subjectId: UUID.eng, subjectName: 'English', score: 60, maxMarks: 100 },
          { subjectId: UUID.phys, subjectName: 'Physics', score: 60, maxMarks: 100 },
        ],
      },
    ],
    curricula: [
      { academicYearId: UUID.yr27, gradeId: UUID.g10, streamId: null, subjectId: UUID.math, maxMarks: 100, status: 'Approved', subject: { id: UUID.math, code: 'MATH', name: 'Mathematics' } },
      { academicYearId: UUID.yr27, gradeId: UUID.g10, streamId: null, subjectId: UUID.eng, maxMarks: 100, status: 'Approved', subject: { id: UUID.eng, code: 'ENG', name: 'English' } },
      { academicYearId: UUID.yr27, gradeId: UUID.g9, streamId: null, subjectId: UUID.math, maxMarks: 100, status: 'Approved', subject: { id: UUID.math, code: 'MATH', name: 'Mathematics' } },
      { academicYearId: UUID.yr27, gradeId: UUID.g9, streamId: null, subjectId: UUID.eng, maxMarks: 100, status: 'Approved', subject: { id: UUID.eng, code: 'ENG', name: 'English' } },
    ],
    decisions: [] as any[],
    suppExams: [] as any[],
    audits: [] as any[],
    guardianLinks: [
      { studentId: UUID.stPass, guardianUserId: UUID.guardianUser, verificationStatus: 'Verified', isActive: true, academicAccess: true, isPrimary: true },
    ],
  };

  const attachDecisionRelations = (d: any, include?: any) => {
    const statusIn: string[] | undefined = include?.supplementaryExams?.where?.status?.in;
    return {
      ...d,
      student: state.students.find((s) => s.id === d.studentId),
      studentEnrollment: state.enrollments.find((e) => e.id === d.studentEnrollmentId),
      academicYear: state.academicYears.find((y) => y.id === d.academicYearId),
      grade: state.grades.find((g) => g.id === d.gradeId),
      supplementaryExams: state.suppExams
        .filter((sx) =>
          sx.annualDecisionId === d.id &&
          sx.status !== 'Cancelled' &&
          (!statusIn || statusIn.includes(sx.status)),
        )
        .map((sx) => ({ ...sx, subject: state.subjects.get(sx.subjectId) })),
    };
  };

  /** A student as read with `enrollments: { select: { annualDecision } }`. */
  const withEnrollments = (student: any) =>
    student
      ? {
          ...student,
          enrollments: state.enrollments
            .filter((e) => e.studentId === student.id)
            .map((e) => {
              const decision = state.decisions.find((d) => d.studentEnrollmentId === e.id);
              return { ...e, annualDecision: decision ? attachDecisionRelations(decision) : null };
            }),
        }
      : null;

  const prisma: any = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    // SELECT id, name, capacity FROM section WHERE id = $1 FOR UPDATE
    $queryRaw: vi.fn(async (_sql: TemplateStringsArray, sectionId: string) =>
      state.sections.filter((s) => s.id === sectionId),
    ),
    systemConfig: {
      findMany: vi.fn(async () => state.systemConfigs),
    },
    academicYear: {
      findUnique: vi.fn(async ({ where }: any) => state.academicYears.find((y) => y.id === where.id) ?? null),
      findFirst: vi.fn(async () => state.academicYears.find((y) => y.isCurrent) ?? null),
      findMany: vi.fn(async ({ where }: any = {}) =>
        where?.id?.in ? state.academicYears.filter((y) => where.id.in.includes(y.id)) : state.academicYears,
      ),
    },
    grade: {
      findUnique: vi.fn(async ({ where }: any) => state.grades.find((g) => g.id === where.id) ?? null),
      findFirst: vi.fn(async ({ where }: any) =>
        state.grades.find((g) => g.gradeNumber === where.gradeNumber && g.isActive === where.isActive) ?? null,
      ),
      findMany: vi.fn(async () => state.grades.filter((g) => g.isActive)),
    },
    section: {
      findUnique: vi.fn(async ({ where }: any) => state.sections.find((s) => s.id === where.id) ?? null),
      findMany: vi.fn(async () => state.sections),
    },
    stream: {
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(async () => null),
    },
    term: {
      findMany: vi.fn(async ({ where }: any) => state.terms.filter((t) => t.academicYearId === where.academicYearId)),
    },
    curriculum: {
      findMany: vi.fn(async ({ where }: any) =>
        state.curricula.filter(
          (c) => c.academicYearId === where.academicYearId && c.gradeId === where.gradeId && c.status === 'Approved',
        ),
      ),
    },
    resultPublication: {
      findMany: vi.fn(async ({ where }: any) =>
        state.publications.filter((p) => p.isCurrent && p.gradeId === where.gradeId),
      ),
    },
    publishedResult: {
      findMany: vi.fn(async ({ where }: any) =>
        state.publishedResults.filter(
          (r) =>
            where.studentEnrollmentId.in.includes(r.studentEnrollmentId) &&
            state.publications.some(
              (p) =>
                p.id === r.resultPublicationId &&
                p.isCurrent === where.resultPublication.isCurrent &&
                p.gradeId === where.resultPublication.gradeId &&
                p.examination.academicYearId === where.resultPublication.examination.academicYearId,
            ),
        ),
      ),
    },
    studentCourseRegistration: {
      findMany: vi.fn(async ({ where }: any) =>
        state.courseRegs
          .filter((r) => where.studentEnrollmentId.in.includes(r.studentEnrollmentId))
          .map((r) => ({ ...r, subject: state.subjects.get(r.subjectId)! })),
      ),
      createMany: vi.fn(async ({ data }: any) => {
        for (const d of data) state.courseRegs.push({ ...d, status: 'Registered' });
        return { count: data.length };
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const r of state.courseRegs) {
          if (
            r.studentEnrollmentId === where.studentEnrollmentId &&
            (!where.OR || where.OR.some((o: any) => o.subjectId === r.subjectId && o.semester === r.semester))
          ) {
            Object.assign(r, data);
            count += 1;
          }
        }
        return { count };
      }),
      count: vi.fn(async ({ where }: any) =>
        state.courseRegs.filter(
          (r) =>
            r.studentEnrollmentId === where.studentEnrollmentId &&
            (!where.status || r.status === where.status) &&
            (!where.OR || where.OR.some((o: any) => o.subjectId === r.subjectId && o.semester === r.semester)),
        ).length,
      ),
    },
    studentAcademicRecord: {
      findMany: vi.fn(async ({ where }: any) =>
        state.externalRecords.filter((rec) => where.studentId.in.includes(rec.studentId)),
      ),
    },
    studentEnrollment: {
      findMany: vi.fn(async ({ where }: any) =>
        state.enrollments.filter(
          (e) =>
            (!where?.academicYearId || e.academicYearId === where.academicYearId) &&
            (!where?.gradeId || e.gradeId === where.gradeId) &&
            (!where?.studentId || e.studentId === where.studentId),
        ),
      ),
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.studentId_academicYearId) {
          return (
            state.enrollments.find(
              (e) =>
                e.studentId === where.studentId_academicYearId.studentId &&
                e.academicYearId === where.studentId_academicYearId.academicYearId,
            ) ?? null
          );
        }
        return state.enrollments.find((e) => e.id === where.id) ?? null;
      }),
      count: vi.fn(async ({ where }: any) =>
        state.enrollments.filter((e) => e.sectionId === where.sectionId && where.status.in.includes(e.status)).length,
      ),
      groupBy: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => {
        const dup = state.enrollments.find(
          (e) => e.studentId === data.studentId && e.academicYearId === data.academicYearId,
        );
        if (dup) throw new Error('Unique constraint violation: studentId + academicYearId');
        const row = { id: nextId(), enrolledAt: new Date(), ...data };
        state.enrollments.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.enrollments.find((e) => e.id === where.id);
        Object.assign(row, data);
        return row;
      }),
    },
    student: {
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.person?.userAccount?.id) {
          return withEnrollments(state.students.find((s) => s.userId === where.person.userAccount.id));
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const st = state.students.find((s) => s.id === where.id);
        Object.assign(st, data);
        return st;
      }),
    },
    parentStudentLink: {
      findMany: vi.fn(async ({ where }: any) => {
        const uid = where?.guardian?.person?.userAccount?.id;
        return state.guardianLinks
          .filter((l) => l.guardianUserId === uid && l.verificationStatus === 'Verified' && l.isActive && l.academicAccess)
          .map((l) => ({ ...l, student: withEnrollments(state.students.find((s) => s.id === l.studentId)) }));
      }),
    },
    annualAcademicDecision: {
      findMany: vi.fn(async ({ where }: any = {}) =>
        state.decisions
          .filter(
            (d) =>
              (!where?.academicYearId || d.academicYearId === where.academicYearId) &&
              (!where?.gradeId || d.gradeId === where.gradeId) &&
              (!where?.studentEnrollmentId?.in || where.studentEnrollmentId.in.includes(d.studentEnrollmentId)),
          )
          .map(attachDecisionRelations),
      ),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const row = state.decisions.find(
          (d) => (where.id && d.id === where.id) || (where.studentEnrollmentId && d.studentEnrollmentId === where.studentEnrollmentId),
        );
        return row ? attachDecisionRelations(row, include) : null;
      }),
      createMany: vi.fn(async ({ data }: any) => {
        let count = 0;
        for (const item of data) {
          if (!state.decisions.some((d) => d.studentEnrollmentId === item.studentEnrollmentId)) {
            state.decisions.push({ id: nextId(), createdAt: new Date(), updatedAt: new Date(), progressionEnrollmentId: null, ...item });
            count += 1;
          }
        }
        return { count };
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const existing = state.decisions.find((d) => d.studentEnrollmentId === where.studentEnrollmentId);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return attachDecisionRelations(existing);
        }
        const row = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), progressionEnrollmentId: null, ...create };
        state.decisions.push(row);
        return attachDecisionRelations(row);
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = state.decisions.find((d) => d.id === where.id);
        Object.assign(existing, data, { updatedAt: new Date() });
        return attachDecisionRelations(existing);
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const d of state.decisions) {
          if (
            d.id === where.id &&
            (where.progressionEnrollmentId !== undefined ? d.progressionEnrollmentId === where.progressionEnrollmentId : true) &&
            (where.status !== undefined ? d.status === where.status : true) &&
            (where.decisionOutcome !== undefined ? d.decisionOutcome === where.decisionOutcome : true)
          ) {
            Object.assign(d, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      }),
    },
    supplementaryExamRecord: {
      findMany: vi.fn(async ({ where }: any = {}) =>
        state.suppExams.filter(
          (s) => !where?.studentEnrollmentId?.in || where.studentEnrollmentId.in.includes(s.studentEnrollmentId),
        ),
      ),
      findUnique: vi.fn(async ({ where }: any) => {
        const row = state.suppExams.find((s) => s.id === where.id);
        if (!row) return null;
        return {
          ...row,
          annualDecision: state.decisions.find((d) => d.id === row.annualDecisionId),
          subject: state.subjects.get(row.subjectId),
        };
      }),
      createManyAndReturn: vi.fn(async ({ data }: any) =>
        data.map((item: any) => {
          const row = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), ...item };
          state.suppExams.push(row);
          return row;
        }),
      ),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.suppExams.find((s) => s.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row, subject: state.subjects.get(row.subjectId) };
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const row of state.suppExams) {
          if (!where?.id?.in || where.id.in.includes(row.id)) {
            Object.assign(row, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      }),
    },
    outboxEvent: { createMany: vi.fn() },
    registrationAudit: {
      create: vi.fn(async ({ data }: any) => {
        state.audits.push(data);
        return data;
      }),
    },
  };
  prisma.$transaction = vi.fn(async (fn: any) => fn(prisma));

  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const realtime = { publish: vi.fn() };
  const service = new AcademicProgressionService(prisma, audit as any, realtime as any);
  return { state, prisma, audit, realtime, service };
}

describe('AcademicProgressionService End-to-End Workflows', () => {
  let h: ReturnType<typeof createProgressionTestHarness>;

  beforeEach(() => {
    h = createProgressionTestHarness();
  });

  it('evaluates grade cohort strictly from official published & verified S1+S2 results, separating Pass, Fail, and Pending', async () => {
    const res = await h.service.evaluateAcademicYearGrade(UUID.yr26, UUID.g9, UUID.registrarUser);
    expect(res).toEqual({ evaluated: 4, updated: 4, passed: 2, failed: 1, pending: 1 });

    const passDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrPass);
    expect(passDec.status).toBe('Passed');
    expect(passDec.progressionStatus).toBe('EligibleForPromotion');
    expect(Number(passDec.overallAnnualAverage)).toBe(65);

    const transferDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrTransfer);
    // Transfer student: the previous school's Semester 1 (60/60/60) is history only; MAFED Semester 2 (70/70/70) alone counts.
    expect(transferDec.status).toBe('Passed');
    expect(Number(transferDec.mathAnnualAverage)).toBe(65); // 60 at the previous school, 70 here

    const failDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrFailMath);
    expect(failDec.status).toBe('Failed');
    expect(failDec.progressionStatus).toBe('EligibleForRepeating');
    expect(failDec.mathPassed).toBe(false);
    expect(failDec.overallPassed).toBe(true);

    const pendingDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrPending);
    expect(pendingDec.status).toBe('Pending');
    expect(pendingDec.decisionOutcome).toBe('Pending');
    expect(pendingDec.progressionStatus).toBe('None');
  });

  it('promotes a passed Grade 9 student to Grade 10 next academic year atomically, preserving ID & history and blocking double promotion', async () => {
    await h.service.evaluateAcademicYearGrade(UUID.yr26, UUID.g9, UUID.registrarUser);
    const passDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrPass);

    const promo = await h.service.confirmPromotion(
      passDec.id,
      { targetAcademicYearId: UUID.yr27, targetGradeId: UUID.g10, targetSectionId: UUID.sec10A },
      { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
    );

    expect(promo.action).toBe('Promoted');
    expect(promo.newEnrollment?.gradeId).toBe(UUID.g10);
    expect(promo.newEnrollment?.academicYearId).toBe(UUID.yr27);
    expect(promo.newEnrollment?.pathway).toBe('Returning');
    expect(promo.newEnrollment?.status).toBe('Active');
    expect(promo.newEnrollment?.studentId).toBe(UUID.stPass);

    // Original Grade 9 enrollment closed cleanly, published results untouched, new courses registered
    const oldEnr = h.state.enrollments.find((e) => e.id === UUID.enrPass);
    expect(oldEnr.status).toBe('Completed');
    expect(h.state.publishedResults.some((r) => r.studentEnrollmentId === UUID.enrPass)).toBe(true);

    // Rejects duplicate promotion on same decision
    await expect(
      h.service.confirmPromotion(
        passDec.id,
        { targetAcademicYearId: UUID.yr27, targetGradeId: UUID.g10, targetSectionId: UUID.sec10A },
        { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(SmisDomainError);

    // Rejects promotion of Failed or Pending students
    const failDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrFailMath);
    await expect(
      h.service.confirmPromotion(
        failDec.id,
        { targetAcademicYearId: UUID.yr27, targetGradeId: UUID.g10, targetSectionId: UUID.sec10A },
        { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('requires Director supplementary policy before finalizing supplementary exam outcome, never mutates PublishedResult, and moves passing/failing students cleanly', async () => {
    await h.service.evaluateAcademicYearGrade(UUID.yr26, UUID.g9, UUID.registrarUser);
    const failDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrFailMath);

    const auth = await h.service.authorizeSupplementaryExam(
      failDec.id,
      { subjectIds: [UUID.math], examDate: '2027-07-10', remarks: 'Approved for Math supplementary' },
      { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
    );
    expect(auth.records).toHaveLength(1);

    // Cannot repeat while supplementary examination is active/pending
    await expect(
      h.service.confirmRepeating(
        failDec.id,
        { targetAcademicYearId: UUID.yr27, targetSectionId: UUID.sec9A27 },
        { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(SmisDomainError);

    await h.service.recordSupplementaryScore(
      auth.records[0].id,
      { score: 72, remarks: 'Scored 72/100' },
      { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
    );

    // Original PublishedResult stays at 45!
    const origMathPubs = h.state.publishedResults.filter(
      (r) => r.studentEnrollmentId === UUID.enrFailMath && r.subjectId === UUID.math,
    );
    expect(origMathPubs.every((r) => r.finalScore === 45)).toBe(true);

    // Unconfigured institutional policy must block final supplementary decision!
    await expect(
      h.service.evaluateSupplementaryDecision(failDec.id, { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 }),
    ).rejects.toThrow(/Supplementary Examination Policy/i);

    // Now Director ratifies institutional supplementary policy
    const suppCfg = h.state.systemConfigs.find((c) => c.key === 'academics.supplementary_policy')!;
    suppCfg.valueJson = {
      configured: true,
      passingMark: 50,
      maxAttempts: 1,
      maxFailedSubjectsAllowed: 2,
      scoreCalculationRule: 'REPLACE_ANNUAL',
      notes: 'Ratified Academic Council Policy',
    };

    const evaluated = await h.service.evaluateSupplementaryDecision(failDec.id, {
      userId: UUID.registrarUser,
      actorCode: ActorCode.ACT_04,
    });
    expect(evaluated.decisionOutcome).toBe('Pass');
    expect(evaluated.status).toBe('Passed');
    expect(evaluated.progressionStatus).toBe('EligibleForPromotion');
    expect(evaluated.supplementaryApplied).toBe(true);
  });

  it('registers a student who fails supplementary (or direct fail) to repeat the SAME grade in the next academic year', async () => {
    const suppCfg = h.state.systemConfigs.find((c) => c.key === 'academics.supplementary_policy')!;
    suppCfg.valueJson = {
      configured: true,
      passingMark: 50,
      maxAttempts: 1,
      maxFailedSubjectsAllowed: 2,
      scoreCalculationRule: 'REPLACE_ANNUAL',
      notes: 'Policy active',
    };

    await h.service.evaluateAcademicYearGrade(UUID.yr26, UUID.g9, UUID.registrarUser);
    const failDec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrFailMath);

    const auth = await h.service.authorizeSupplementaryExam(
      failDec.id,
      { subjectIds: [UUID.math] },
      { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
    );
    await h.service.recordSupplementaryScore(
      auth.records[0].id,
      { score: 38 },
      { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
    );
    const evaluated = await h.service.evaluateSupplementaryDecision(failDec.id, {
      userId: UUID.registrarUser,
      actorCode: ActorCode.ACT_04,
    });
    expect(evaluated.decisionOutcome).toBe('Fail');
    expect(evaluated.progressionStatus).toBe('EligibleForRepeating');

    const rep = await h.service.confirmRepeating(
      failDec.id,
      { targetAcademicYearId: UUID.yr27, targetSectionId: UUID.sec9A27, notes: 'Repeating Grade 9' },
      { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
    );
    expect(rep.action).toBe('Repeating');
    expect(rep.newEnrollment.gradeId).toBe(UUID.g9);
    expect(rep.newEnrollment.status).toBe('Repeating');
    expect(rep.newEnrollment.academicYearId).toBe(UUID.yr27);

    // Prevent repeating twice for the same decision
    await expect(
      h.service.confirmRepeating(
        failDec.id,
        { targetAcademicYearId: UUID.yr27, targetSectionId: UUID.sec9A27 },
        { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('enforces Student and Guardian read-only authorization boundaries on getStudentProgression', async () => {
    await h.service.evaluateAcademicYearGrade(UUID.yr26, UUID.g9, UUID.registrarUser);

    const own = await h.service.getStudentProgression({
      userId: UUID.studentPassUser,
      actorCode: ActorCode.ACT_11,
    } as any);
    expect(own.decision?.status).toBe('Passed');

    // Student cannot inspect another student
    await expect(
      h.service.getStudentProgression(
        { userId: UUID.studentPassUser, actorCode: ActorCode.ACT_11 } as any,
        UUID.stFailMath,
      ),
    ).rejects.toThrow(SmisDomainError);

    // Verified Guardian sees linked ward, rejected for unrelated ward
    const ward = await h.service.getStudentProgression(
      { userId: UUID.guardianUser, actorCode: ActorCode.ACT_12 } as any,
      UUID.stPass,
    );
    expect(ward.decision?.studentId).toBe(UUID.stPass);

    await expect(
      h.service.getStudentProgression(
        { userId: UUID.guardianUser, actorCode: ActorCode.ACT_12 } as any,
        UUID.stFailMath,
      ),
    ).rejects.toThrow(SmisDomainError);
  });

  it('refuses one-step graduation of Grade 12 and rejects promotions into closed academic years', async () => {
    const g12EnrId = '99999999-9999-4999-8999-999999999912';
    h.state.enrollments.push({
      id: g12EnrId,
      studentId: UUID.stPass,
      academicYearId: UUID.yr26,
      gradeId: UUID.g12,
      sectionId: UUID.sec9A,
      streamId: null,
      pathway: 'New',
      admissionSemester: 1,
      status: 'Active',
      enrolledAt: new Date('2026-09-02'),
    });
    h.state.courseRegs.push(
      { studentEnrollmentId: g12EnrId, subjectId: UUID.math, semester: 'Semester 1', maxMarks: 100, status: 'Registered' },
      { studentEnrollmentId: g12EnrId, subjectId: UUID.math, semester: 'Semester 2', maxMarks: 100, status: 'Registered' },
      { studentEnrollmentId: g12EnrId, subjectId: UUID.eng, semester: 'Semester 1', maxMarks: 100, status: 'Registered' },
      { studentEnrollmentId: g12EnrId, subjectId: UUID.eng, semester: 'Semester 2', maxMarks: 100, status: 'Registered' },
    );
    h.state.publications.push(
      {
        id: '77777777-7777-4777-8777-777777777711',
        isCurrent: true,
        gradeId: UUID.g12,
        examinationId: '66666666-6666-4666-8666-666666666611',
        versionNo: 1,
        publishedAt: new Date('2027-01-20'),
        examination: { id: '66666666-6666-4666-8666-666666666611', name: 'G12 S1', termId: UUID.term1, academicYearId: UUID.yr26 },
      },
      {
        id: '77777777-7777-4777-8777-777777777712',
        isCurrent: true,
        gradeId: UUID.g12,
        examinationId: '66666666-6666-4666-8666-666666666612',
        versionNo: 1,
        publishedAt: new Date('2027-06-20'),
        examination: { id: '66666666-6666-4666-8666-666666666612', name: 'G12 S2', termId: UUID.term2, academicYearId: UUID.yr26 },
      },
    );
    h.state.publishedResults.push(
      { studentEnrollmentId: g12EnrId, subjectId: UUID.math, resultPublicationId: '77777777-7777-4777-8777-777777777711', finalScore: 80, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: g12EnrId, subjectId: UUID.math, resultPublicationId: '77777777-7777-4777-8777-777777777712', finalScore: 80, publishedAt: new Date('2027-06-20') },
      { studentEnrollmentId: g12EnrId, subjectId: UUID.eng, resultPublicationId: '77777777-7777-4777-8777-777777777711', finalScore: 80, publishedAt: new Date('2027-01-20') },
      { studentEnrollmentId: g12EnrId, subjectId: UUID.eng, resultPublicationId: '77777777-7777-4777-8777-777777777712', finalScore: 80, publishedAt: new Date('2027-06-20') },
    );

    await h.service.evaluateAcademicYearGrade(UUID.yr26, UUID.g12, UUID.registrarUser);
    const g12Dec = h.state.decisions.find((d) => d.studentEnrollmentId === g12EnrId);
    expect(g12Dec.progressionStatus).toBe('EligibleForGraduation');

    // Graduation is the Director's decision on a case the Registrar opened, never a one-step confirmation.
    await expect(
      h.service.confirmPromotion(g12Dec.id, {}, { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 }),
    ).rejects.toThrow(/graduation approval/);
    expect(h.state.students.find((s) => s.id === UUID.stPass)!.currentLifecycleStatus).not.toBe('Graduated');

    // Closed target academic year must block Grade 9 -> Grade 10 promotion
    await h.service.evaluateAcademicYearGrade(UUID.yr26, UUID.g9, UUID.registrarUser);
    h.state.academicYears.find((y) => y.id === UUID.yr27)!.status = 'Closed';
    const g9Dec = h.state.decisions.find((d) => d.studentEnrollmentId === UUID.enrPass);
    await expect(
      h.service.confirmPromotion(
        g9Dec.id,
        { targetAcademicYearId: UUID.yr27, targetGradeId: UUID.g10, targetSectionId: UUID.sec10A },
        { userId: UUID.registrarUser, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/YEAR_NOT_OPEN|closed/i);
  });
});
