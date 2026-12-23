import { describe, it, expect, vi } from 'vitest';
import { YearResultsService } from '../../src/examinations/year-results.service.js';
import { ConsolidatedResultsService } from '../../src/examinations/consolidated-results.service.js';
import { PreliminaryResultsService } from '../../src/examinations/preliminary-results.service.js';
import { AcademicRecordsService } from '../../src/portals/academic-records.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { planCurriculumCourses } from '../../src/academics/course-enrollment.js';
import { ActorCode, SmisDomainError } from '@mafed/shared';

const AY_ID = '11111111-1111-4111-8111-111111111111';
const GRADE_ID = '22222222-2222-4222-8222-222222222222';
const SEC_A = '33333333-3333-4333-8333-333333333331';
const SEC_B = '33333333-3333-4333-8333-333333333332';
const SUB_MATH = '44444444-4444-4444-8444-444444444441';
const SUB_ENG = '44444444-4444-4444-8444-444444444442';
const EX_S1 = '55555555-5555-4555-8555-555555555551';
const EX_S2 = '55555555-5555-4555-8555-555555555552';
const ENR_1 = '66666666-6666-4666-8666-666666666661';
const ENR_2 = '66666666-6666-4666-8666-666666666662';
const ENR_TX = '66666666-6666-4666-8666-666666666663'; // Transfer student joining in Semester 2
const STU_1 = '77777777-7777-4777-8777-777777777771';
const STU_2 = '77777777-7777-4777-8777-777777777772';
const STU_TX = '77777777-7777-4777-8777-777777777773';

interface FixtureState {
  published: any[];
  pendingLines: any[];
  allSubmissions: any[];
  draftMarks: any[];
  previousRecords: any[];
  regs: any[];
}

function buildPrismaForYearResults(state: FixtureState) {
  const cohort = [
    {
      id: ENR_1,
      student_id: STU_1,
      section_id: SEC_A,
      section_name: 'A',
      admission_semester: 1,
      student_code: 'MAF-001',
      first_name: 'Abebe',
      middle_name: null,
      last_name: 'Kebede',
    },
    {
      id: ENR_2,
      student_id: STU_2,
      section_id: SEC_B,
      section_name: 'B',
      admission_semester: 1,
      student_code: 'MAF-002',
      first_name: 'Hana',
      middle_name: null,
      last_name: 'Bekele',
    },
    {
      id: ENR_TX,
      student_id: STU_TX,
      section_id: SEC_A,
      section_name: 'A',
      admission_semester: 2,
      student_code: 'MAF-003',
      first_name: 'Dawit',
      middle_name: null,
      last_name: 'Tadesse',
    },
  ];
  const exams = [
    { id: EX_S1, name: 'Semester 1 Final', status: 'Active', term_name: 'Semester 1', sequence_no: 1 },
    { id: EX_S2, name: 'Semester 2 Final', status: 'Active', term_name: 'Semester 2', sequence_no: 2 },
  ];
  const assignments = [
    { section_id: SEC_A, subject_id: SUB_MATH, teacher_name: 'Teacher Math' },
    { section_id: SEC_A, subject_id: SUB_ENG, teacher_name: 'Teacher English' },
    { section_id: SEC_B, subject_id: SUB_MATH, teacher_name: 'Teacher Math' },
    { section_id: SEC_B, subject_id: SUB_ENG, teacher_name: 'Teacher English' },
  ];

  // YearResultsService issues parameterized tagged-template $queryRaw calls in fixed order
  const prisma: any = {
    academicYear: { findFirst: vi.fn().mockResolvedValue({ id: AY_ID }) },
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join(' ').replace(/\s+/g, ' ').trim();
      if (sql.includes('FROM academic_year y, grade g')) {
        return [{ year_name: '2026/2027', year_code: '2026-2027', grade_name: 'Grade 9' }];
      }
      if (sql.includes('FROM student_enrollment se JOIN academic_year y')) {
        return [
          {
            id: ENR_1,
            academic_year_id: AY_ID,
            grade_id: GRADE_ID,
            year_name: '2026/2027',
            is_current: true,
            status: 'Active',
          },
          {
            id: ENR_TX,
            academic_year_id: AY_ID,
            grade_id: GRADE_ID,
            year_name: '2026/2027',
            is_current: true,
            status: 'Active',
          },
        ].filter((e) => !values[0] || e.id === (values[0] === STU_TX ? ENR_TX : ENR_1));
      }
      if (sql.includes('FROM student_enrollment se JOIN student st')) return cohort;
      if (sql.includes('FROM course_registration r')) return state.regs;
      if (sql.includes('FROM published_result pr')) return state.published;
      if (sql.includes('FROM latest x JOIN mark_submission_line l')) return state.pendingLines;
      if (sql.includes('FROM mark_submission ms JOIN examination e')) return state.allSubmissions;
      if (sql.includes('FROM student_mark sm')) return state.draftMarks;
      if (sql.includes('FROM student_academic_record r')) return state.previousRecords;
      if (sql.includes('FROM examination e JOIN term t')) return exams;
      if (sql.includes('FROM teacher_assignment ta')) return assignments;
      if (sql.includes('FROM mark_approval ma')) return [];
      if (sql.includes('FROM subject WHERE lower(trim(name))')) {
        return [
          { id: SUB_MATH, code: 'MATH9', name: 'Mathematics' },
          { id: SUB_ENG, code: 'ENG9', name: 'English' },
        ];
      }
      return [];
    }),
  };
  return prisma;
}

describe('Unified Student Results Workflow & Transfer Integration', () => {
  it('auto-populates DeptHead-approved S1 marks, computes S2 averages & cohort ranks, and integrates Transfer Previous School marks read-only with original scale', async () => {
    const baseRegs = [
      // ENR_1 & ENR_2: full year (S1 & S2); ENR_TX: joined in Semester 2 (only S2 MAFED regs)
      { enrollment_id: ENR_1, subject_id: SUB_MATH, section_id: SEC_A, semester: 'Semester 1', code: 'MATH9', name: 'Mathematics' },
      { enrollment_id: ENR_1, subject_id: SUB_ENG, section_id: SEC_A, semester: 'Semester 1', code: 'ENG9', name: 'English' },
      { enrollment_id: ENR_1, subject_id: SUB_MATH, section_id: SEC_A, semester: 'Semester 2', code: 'MATH9', name: 'Mathematics' },
      { enrollment_id: ENR_1, subject_id: SUB_ENG, section_id: SEC_A, semester: 'Semester 2', code: 'ENG9', name: 'English' },
      { enrollment_id: ENR_2, subject_id: SUB_MATH, section_id: SEC_B, semester: 'Semester 1', code: 'MATH9', name: 'Mathematics' },
      { enrollment_id: ENR_2, subject_id: SUB_ENG, section_id: SEC_B, semester: 'Semester 1', code: 'ENG9', name: 'English' },
      { enrollment_id: ENR_2, subject_id: SUB_MATH, section_id: SEC_B, semester: 'Semester 2', code: 'MATH9', name: 'Mathematics' },
      { enrollment_id: ENR_2, subject_id: SUB_ENG, section_id: SEC_B, semester: 'Semester 2', code: 'ENG9', name: 'English' },
      { enrollment_id: ENR_TX, subject_id: SUB_MATH, section_id: SEC_A, semester: 'Semester 2', code: 'MATH9', name: 'Mathematics' },
      { enrollment_id: ENR_TX, subject_id: SUB_ENG, section_id: SEC_A, semester: 'Semester 2', code: 'ENG9', name: 'English' },
    ];

    const state: FixtureState = {
      regs: baseRegs,
      published: [],
      pendingLines: [],
      allSubmissions: [
        // Math S1 approved by DeptHead (SubjectApproved), English S1 only Submitted (awaiting DeptHead)
        {
          id: 'sub-a-m1',
          examination_id: EX_S1,
          section_id: SEC_A,
          subject_id: SUB_MATH,
          status: 'SubjectApproved',
          term_name: 'Semester 1',
          sequence_no: 1,
          submitted_by_name: 'Teacher Math',
          line_count: 1,
          avg_score: 88,
        },
        {
          id: 'sub-a-e1',
          examination_id: EX_S1,
          section_id: SEC_A,
          subject_id: SUB_ENG,
          status: 'Submitted',
          term_name: 'Semester 1',
          sequence_no: 1,
          submitted_by_name: 'Teacher English',
          line_count: 1,
          avg_score: 76,
        },
      ],
      draftMarks: [],
      previousRecords: [
        // Transfer student ENR_TX completed Grade 9 Semester 1 at previous school (custom grading scale /50 for Math & /100 for English)
        {
          student_id: STU_TX,
          academic_year_id: AY_ID,
          academic_year: '2026-2027',
          grade_id: GRADE_ID,
          grade: 'Grade 9',
          semester: 'Semester 1',
          school_name: 'Bole Preparatory Academy',
          source_type: 'TransferHistorical',
          subjects_json: [
            { subjectId: SUB_MATH, subjectName: 'Mathematics', score: 45, maxMarks: 50 },
            { subjectId: SUB_ENG, subjectName: 'English', score: 80, maxMarks: 100 },
          ],
        },
      ],
    };

    state.pendingLines = [
      {
        submission_id: 'sub-a-m1',
        enrollment_id: ENR_1,
        subject_id: SUB_MATH,
        examination_id: EX_S1,
        term_name: 'Semester 1',
        sequence_no: 1,
        score: '88',
        status: 'SubjectApproved',
        component_breakdown_json: {
          c1: { name: 'Test', rawScore: 18, maxScore: 20 },
          c2: { name: 'Assignment', rawScore: 18, maxScore: 20 },
          c3: { name: 'Final Examination', rawScore: 52, maxScore: 60 },
        },
      },
    ];

    const prisma = buildPrismaForYearResults(state);
    const service = new YearResultsService(prisma);

    // Phase 1: One subject DeptHead-approved, one subject still with DeptHead -> S1 incomplete, cannot forward
    const rawPhase1 = await service.build(AY_ID, GRADE_ID, true);
    const secAPhase1 = service.slice(rawPhase1, { sectionId: SEC_A });
    const stu1Phase1 = secAPhase1.students.find((s) => s.enrollmentId === ENR_1)!;
    expect(stu1Phase1.subjects.find((s) => s.subjectId === SUB_MATH)!.s1).toMatchObject({
      value: 88,
      state: 'pending_approval',
      components: { test: 18, assignment: 18, finalExam: 52, finalExamMax: 60 },
    });
    expect(stu1Phase1.subjects.find((s) => s.subjectId === SUB_ENG)!.s1).toMatchObject({
      value: null,
      state: 'awaiting_department',
    });
    expect(stu1Phase1.semester1.complete).toBe(false);
    expect(stu1Phase1.semester1.gradeRank).toBeNull();
    expect(secAPhase1.semesters!.semester1.readyToForward).toBe(false);
    expect(secAPhase1.semesters!.semester1.readyToPublish).toBe(false);

    // Transfer student already displays PREVIOUS SCHOOL Semester 1 marks with original scale preserved, read-only, excluded from MAFED ranks
    const txPhase1 = secAPhase1.students.find((s) => s.enrollmentId === ENR_TX)!;
    const txMathS1 = txPhase1.subjects.find((s) => s.subjectId === SUB_MATH)!.s1;
    expect(txMathS1).toMatchObject({
      state: 'previous_school',
      origin: 'previous_school',
      source: { score: 45, maxMarks: 50, schoolName: 'Bole Preparatory Academy', readOnly: true },
    });
    expect(txPhase1.semester1.includesPreviousSchool).toBe(true);
    expect(txPhase1.semester1.rawTotal).toBe(125); // 45 + 80 original sum
    expect(txPhase1.semester1.rawMaxTotal).toBe(150); // 50 + 100 original scales
    expect(txPhase1.semester1.average).toBe(83.33); // (45+80)/(50+100)*100
    expect(txPhase1.semester1.gradeRank).toBeNull();
    expect(txPhase1.semester1.sectionRank).toBeNull();

    // Student portal (includePending=false) MUST NOT expose unapproved Math mark
    const studentViewUnpub = await service.forStudent(STU_1, AY_ID);
    expect(studentViewUnpub.table!.student!.subjects.find((s) => s.subjectId === SUB_MATH)!.s1).toMatchObject({
      value: null,
      state: 'missing',
    });

    // Phase 2: Department Head approves English S1 in Sec A & both S1 subjects in Sec B -> Sec A readyToForward (despite ENR_TX having S1 transfer!)
    state.allSubmissions[1]!.status = 'SubjectApproved';
    state.pendingLines.push({
      submission_id: 'sub-a-e1',
      enrollment_id: ENR_1,
      subject_id: SUB_ENG,
      examination_id: EX_S1,
      term_name: 'Semester 1',
      sequence_no: 1,
      score: '76',
      status: 'SubjectApproved',
      component_breakdown_json: {},
    });
    state.allSubmissions.push(
      { id: 'sub-b-m1', examination_id: EX_S1, section_id: SEC_B, subject_id: SUB_MATH, status: 'SubjectApproved', term_name: 'Semester 1', sequence_no: 1, submitted_by_name: 'Teacher Math', line_count: 1, avg_score: 92 },
      { id: 'sub-b-e1', examination_id: EX_S1, section_id: SEC_B, subject_id: SUB_ENG, status: 'SubjectApproved', term_name: 'Semester 1', sequence_no: 1, submitted_by_name: 'Teacher English', line_count: 1, avg_score: 90 },
    );
    state.pendingLines.push(
      { submission_id: 'sub-b-m1', enrollment_id: ENR_2, subject_id: SUB_MATH, examination_id: EX_S1, term_name: 'Semester 1', sequence_no: 1, score: '92', status: 'SubjectApproved', component_breakdown_json: {} },
      { submission_id: 'sub-b-e1', enrollment_id: ENR_2, subject_id: SUB_ENG, examination_id: EX_S1, term_name: 'Semester 1', sequence_no: 1, score: '90', status: 'SubjectApproved', component_breakdown_json: {} },
    );

    const service2 = new YearResultsService(prisma); // fresh instance simulates epoch invalidation
    const rawPhase2 = await service2.build(AY_ID, GRADE_ID, true);
    const secAPhase2 = service2.slice(rawPhase2, { sectionId: SEC_A });
    expect(secAPhase2.semesters!.semester1.readyToForward).toBe(true);
    expect(secAPhase2.semesters!.semester1.readyToPublish).toBe(false);
    const stu1Phase2 = secAPhase2.students.find((s) => s.enrollmentId === ENR_1)!;
    expect(stu1Phase2.semester1.total).toBe(164);
    expect(stu1Phase2.semester1.average).toBe(82);
    expect(stu1Phase2.semester1.sectionRank).toBe(1);
    expect(stu1Phase2.semester1.gradeRank).toBe(2); // Behind STU_2 (avg 91) across the grade!
    expect(stu1Phase2.semester2.total).toBeNull();
    expect(stu1Phase2.yearly.average).toBeNull();

    // Phase 3: Registrar publishes S1, then Semester 2 completes & publishes -> S1 preserved + S2 + Yearly averages & ranks match!
    state.pendingLines = [];
    state.allSubmissions.forEach((s) => (s.status = 'Published'));
    state.published = [
      { enrollment_id: ENR_1, subject_id: SUB_MATH, examination_id: EX_S1, term_name: 'Semester 1', sequence_no: 1, score: '88', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_1, subject_id: SUB_ENG, examination_id: EX_S1, term_name: 'Semester 1', sequence_no: 1, score: '76', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_2, subject_id: SUB_MATH, examination_id: EX_S1, term_name: 'Semester 1', sequence_no: 1, score: '92', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_2, subject_id: SUB_ENG, examination_id: EX_S1, term_name: 'Semester 1', sequence_no: 1, score: '90', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_1, subject_id: SUB_MATH, examination_id: EX_S2, term_name: 'Semester 2', sequence_no: 2, score: '90', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_1, subject_id: SUB_ENG, examination_id: EX_S2, term_name: 'Semester 2', sequence_no: 2, score: '84', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_2, subject_id: SUB_MATH, examination_id: EX_S2, term_name: 'Semester 2', sequence_no: 2, score: '94', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_2, subject_id: SUB_ENG, examination_id: EX_S2, term_name: 'Semester 2', sequence_no: 2, score: '96', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_TX, subject_id: SUB_MATH, examination_id: EX_S2, term_name: 'Semester 2', sequence_no: 2, score: '82', component_snapshot_json: {}, published_at: new Date() },
      { enrollment_id: ENR_TX, subject_id: SUB_ENG, examination_id: EX_S2, term_name: 'Semester 2', sequence_no: 2, score: '88', component_snapshot_json: {}, published_at: new Date() },
    ];

    const service3 = new YearResultsService(prisma);
    const stu1Pub = await service3.forStudent(STU_1, AY_ID);
    const mathRow = stu1Pub.table!.student!.subjects.find((s) => s.subjectId === SUB_MATH)!;
    expect(mathRow.s1.value).toBe(88);
    expect(mathRow.s2.value).toBe(90);
    expect(mathRow.average).toBe(89);
    expect(stu1Pub.table!.student!.yearly.average).toBe(84.5); // ((88+90)/2 + (76+84)/2)/2
    expect(stu1Pub.table!.student!.yearly.gradeRank).toBe(2);

    // Transfer student sees BOTH Previous School S1 (45/50 Math) and MAFED S2 (82 Math) in ONE unified student record!
    const txPub = await service3.forStudent(STU_TX, AY_ID);
    const txMath = txPub.table!.student!.subjects.find((s) => s.subjectId === SUB_MATH)!;
    expect(txMath.s1.origin).toBe('previous_school');
    expect(txMath.s1.source).toMatchObject({ score: 45, maxMarks: 50, readOnly: true });
    expect(txMath.s2).toMatchObject({ value: 82, origin: 'mafed', state: 'published' });
    // Transfer student excluded from MAFED yearly rank because S1 came from previous school, while eligible in S2
    expect(txPub.table!.student!.semester1.gradeRank).toBeNull();
    expect(txPub.table!.student!.semester2.sectionRank).toBe(2); // behind STU_1 (87 avg) vs TX (85 avg) in Sec A
    expect(txPub.table!.student!.yearly.gradeRank).toBeNull();
  });

  it('registers only Semester 2 courses when a Transfer student admits in Semester 2 and preserves custom previous-school scales in AcademicRecordsService', async () => {
    const mockDb: any = {
      curriculum: {
        findMany: vi.fn().mockResolvedValue([
          { subjectId: SUB_MATH, semester: 'Both', maxMarks: 100 },
          { subjectId: SUB_ENG, semester: 'Both', maxMarks: 100 },
        ]),
      },
      subject: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const plan = await planCurriculumCourses(mockDb, {
      academicYearId: AY_ID,
      academicYearName: '2026-2027',
      gradeId: GRADE_ID,
      gradeName: 'Grade 9',
      requiresStream: false,
      semesters: ['Semester 2'],
    });
    expect(plan).toHaveLength(2);
    expect(plan.every((p) => p.semester === 'Semester 2')).toBe(true);

    // Verify AcademicRecordsService preserves custom scale (e.g. /50 or /60) without rejecting or mutating score
    const recordsService = new AcademicRecordsService({} as any, {} as any, {} as any);
    const norm = (recordsService as any).normalizeSubjects([
      { subjectId: SUB_MATH, subjectName: 'Mathematics', score: 45, maxMarks: 50 },
    ]);
    expect(norm.subjects[0]).toMatchObject({ score: 45, maxMarks: 50, percentage: 90 });
    expect(norm.totalMarks).toBe(45);
    expect(norm.maxTotalMarks).toBe(50);
  });

  it('enforces student & guardian isolation and prevents Registrar from silently altering current MAFED marks', async () => {
    const studentPrisma: any = {
      student: { findFirst: vi.fn().mockResolvedValue({ id: STU_1, studentCode: 'MAF-001' }) },
      parentStudentLink: { findMany: vi.fn().mockResolvedValue([{ studentId: STU_1, student: { studentCode: 'MAF-001' } }]) },
    };
    const resService = new StudentAcademicResultsService(studentPrisma);

    await expect(
      resService.resolveStudentForSession({ userId: 'u1', actorCode: ActorCode.ACT_11, personId: 'p1' } as any, STU_2),
    ).rejects.toBeInstanceOf(SmisDomainError);

    await expect(
      resService.resolveStudentForSession({ userId: 'g1', actorCode: ActorCode.ACT_12, personId: 'gp1' } as any, STU_2),
    ).rejects.toBeInstanceOf(SmisDomainError);

    // Registrar cannot write a current-year MAFED record bypassing approval chain
    const recPrisma: any = {
      student: {
        findFirst: vi.fn().mockResolvedValue({
          id: STU_1,
          person: {},
          enrollments: [{ id: ENR_1, academicYearId: AY_ID, gradeId: GRADE_ID, status: 'Active' }],
        }),
      },
      academicYear: { findUnique: vi.fn().mockResolvedValue({ id: AY_ID, code: '2026-2027', name: '2026/2027' }) },
      grade: { findUnique: vi.fn().mockResolvedValue({ id: GRADE_ID, name: 'Grade 9', gradeNumber: 9 }) },
    };
    const recService = new AcademicRecordsService(recPrisma, { log: vi.fn() } as any, {} as any);
    await expect(
      recService.saveStudentAcademicRecord(
        {
          studentId: STU_1,
          academicYearId: AY_ID,
          gradeId: GRADE_ID,
          sourceType: 'MAFED',
          termName: 'Semester 1',
          subjects: [{ subjectName: 'Mathematics', score: 99, maxMarks: 100 }],
        },
        { userId: 'reg-1', actorCode: ActorCode.ACT_04, enforceApprovalChain: true },
      ),
    ).rejects.toMatchObject({ message: expect.stringMatching(/approved mark submissions/i) });
  });

  it('excludes leftover Semester 1 MAFED registrations for S2 transfer admits and TransferHistorical records in YearResultsService & ConsolidatedResultsService', async () => {
    // Even if leftover Semester 1 MAFED course_registration rows exist on an S2-admitted transfer student (ENR_TX),
    // Semester 1 completion counts, forwarding readiness, and consolidated cells must only count ENR_1 (1/1).
    const leftoverRegs = [
      { enrollment_id: ENR_1, subject_id: SUB_MATH, section_id: SEC_A, semester: 'Semester 1', code: 'MATH9', name: 'Mathematics' },
      { enrollment_id: ENR_TX, subject_id: SUB_MATH, section_id: SEC_A, semester: 'Semester 1', code: 'MATH9', name: 'Mathematics' },
    ];
    const state: FixtureState = {
      regs: leftoverRegs,
      published: [],
      pendingLines: [
        {
          submission_id: 'sub-a-m1',
          enrollment_id: ENR_1,
          subject_id: SUB_MATH,
          examination_id: EX_S1,
          term_name: 'Semester 1',
          sequence_no: 1,
          score: '91',
          status: 'GradeApproved',
          component_breakdown_json: {},
        },
      ],
      allSubmissions: [
        {
          id: 'sub-a-m1',
          examination_id: EX_S1,
          section_id: SEC_A,
          subject_id: SUB_MATH,
          status: 'GradeApproved',
          term_name: 'Semester 1',
          sequence_no: 1,
          submitted_by_name: 'Teacher Math',
          line_count: 1,
          avg_score: 91,
        },
      ],
      draftMarks: [],
      previousRecords: [
        {
          student_id: STU_TX,
          academic_year_id: AY_ID,
          academic_year: '2026-2027',
          grade_id: GRADE_ID,
          grade: 'Grade 9',
          semester: 'Semester 1',
          school_name: 'Bole Preparatory Academy',
          source_type: 'TransferHistorical',
          subjects_json: [{ subjectId: SUB_MATH, subjectName: 'Mathematics', score: 45, maxMarks: 50 }],
        },
      ],
    };

    const yearPrisma = buildPrismaForYearResults(state);
    const yearSvc = new YearResultsService(yearPrisma);
    const secA = yearSvc.slice(await yearSvc.build(AY_ID, GRADE_ID, true), { sectionId: SEC_A });

    expect(secA.semesters!.semester1.sheets.find((sh) => sh.subjectId === SUB_MATH)).toMatchObject({
      expectedStudents: 1,
      submittedLines: 1,
      status: 'GradeApproved',
    });
    expect(secA.semesters!.semester1.readyToForward).toBe(false); // already GradeApproved, ready to publish
    expect(secA.semesters!.semester1.readyToPublish).toBe(true);
    expect(secA.semesters!.semester1.blockingReasons).toEqual([]);
    expect(secA.students.find((s) => s.enrollmentId === ENR_TX)!.subjects[0]!.s1.origin).toBe('previous_school');

    // ConsolidatedResultsService.build must also exclude covered TransferHistorical / S2 transfer S1 registrations
    const consolidatedPrisma: any = {
      grade: { findUnique: vi.fn().mockResolvedValue({ id: GRADE_ID, name: 'Grade 9' }) },
      academicYear: { findUnique: vi.fn().mockResolvedValue({ id: AY_ID, name: '2026/2027', code: '2026-2027' }) },
      section: { findMany: vi.fn().mockResolvedValue([{ id: SEC_A, name: 'A' }]) },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue([
          { subjectId: SUB_MATH, name: 'Test' },
          { subjectId: SUB_MATH, name: 'Assignment' },
          { subjectId: SUB_MATH, name: 'Final Examination' },
        ]),
      },
      studentAcademicRecord: {
        findMany: vi.fn().mockResolvedValue([
          {
            studentId: STU_TX,
            academicYearId: AY_ID,
            academicYear: '2026-2027',
            gradeId: GRADE_ID,
            grade: 'Grade 9',
            subjectsJson: [{ subjectId: SUB_MATH, subjectName: 'Mathematics', score: 45, maxMarks: 50 }],
          },
        ]),
      },
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join(' ').replace(/\s+/g, ' ').trim();
        if (sql.includes('FROM examination e LEFT JOIN term t')) {
          return [{ id: EX_S1, name: 'Semester 1 Final', status: 'Active', academicYearId: AY_ID, gradeId: GRADE_ID, termId: 't1', termName: 'Semester 1', termSeq: 1 }];
        }
        if (sql.includes('FROM student_enrollment se JOIN student st')) {
          return [
            { enrollment_id: ENR_1, section_id: SEC_A, student_id: STU_1, student_code: 'MAF-001', first_name: 'Abebe', middle_name: null, last_name: 'Kebede' },
            { enrollment_id: ENR_TX, section_id: SEC_A, student_id: STU_TX, student_code: 'MAF-003', first_name: 'Dawit', middle_name: null, last_name: 'Tadesse' },
          ];
        }
        if (sql.includes('FROM course_registration cr')) {
          return [
            { enrollment_id: ENR_1, subject_id: SUB_MATH, code: 'MATH9', name: 'Mathematics' },
            { enrollment_id: ENR_TX, subject_id: SUB_MATH, code: 'MATH9', name: 'Mathematics' },
          ];
        }
        if (sql.includes('WITH latest AS')) {
          return [
            {
              sheet_id: 'sub-a-m1',
              enrollment_id: ENR_1,
              total: 91,
              breakdown: {
                c1: { name: 'Test', rawScore: 18 },
                c2: { name: 'Assignment', rawScore: 18 },
                c3: { name: 'Final Examination', rawScore: 55 },
              },
            },
          ];
        }
        if (sql.includes('FROM mark_submission ms')) {
          return [{ id: 'sub-a-m1', section_id: SEC_A, subject_id: SUB_MATH, status: 'SubjectApproved', submitted_at: null, teacher: 'Teacher Math', versions: 1 }];
        }
        return [];
      }),
    };
    const consolidatedSvc = new ConsolidatedResultsService(consolidatedPrisma);
    const matrix = await consolidatedSvc.build(EX_S1, { sectionId: SEC_A, gradeId: GRADE_ID });
    expect(matrix.sectionReadiness[0]!.readyToForward).toBe(true);
    expect(matrix.courseSheets[0]!.students).toBe(1);
    const txRow = matrix.students.find((r) => r.studentEnrollmentId === ENR_TX)!;
    expect(txRow.coursesRegistered).toBe(0);
    expect(txRow.status).toBe('NoCourses');
  });

  it('suppresses S1 preliminary MAFED slots for S2-admitted transfer students in PreliminaryResultsService', async () => {
    const prelimPrisma: any = {
      student: { findFirst: vi.fn().mockResolvedValue({ id: STU_TX, studentCode: 'MAF-003' }) },
      studentEnrollment: {
        findFirst: vi.fn().mockResolvedValue({
          id: ENR_TX,
          studentId: STU_TX,
          academicYearId: AY_ID,
          gradeId: GRADE_ID,
          sectionId: SEC_A,
          admissionSemester: 2,
        }),
      },
      examination: {
        findMany: vi.fn().mockResolvedValue([
          { id: EX_S1, name: 'S1 Final', status: 'Active', termId: 't1', examWindowStart: new Date() },
          { id: EX_S2, name: 'S2 Final', status: 'Active', termId: 't2', examWindowStart: new Date() },
        ]),
      },
      studentCourseRegistration: {
        findMany: vi.fn().mockResolvedValue([
          { subjectId: SUB_MATH, semester: 'Semester 1' },
          { subjectId: SUB_MATH, semester: 'Semester 2' },
        ]),
      },
      academicYear: { findUnique: vi.fn().mockResolvedValue({ name: '2026/2027', code: '2026-2027' }) },
      grade: { findUnique: vi.fn().mockResolvedValue({ name: 'Grade 9' }) },
      studentAcademicRecord: { findMany: vi.fn().mockResolvedValue([]) },
      term: {
        findMany: vi.fn().mockResolvedValue([
          { id: 't1', name: 'Semester 1', sequenceNo: 1 },
          { id: 't2', name: 'Semester 2', sequenceNo: 2 },
        ]),
      },
      assessmentComponent: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'c1', examinationId: EX_S1, subjectId: SUB_MATH, name: 'Test', maxScore: 20, weightPercent: 20 },
          { id: 'c2', examinationId: EX_S2, subjectId: SUB_MATH, name: 'Test', maxScore: 20, weightPercent: 20 },
        ]),
      },
      subject: { findMany: vi.fn().mockResolvedValue([{ id: SUB_MATH, name: 'Mathematics', code: 'MATH9' }]) },
      markSubmission: { findMany: vi.fn().mockResolvedValue([{ examinationId: EX_S2, subjectId: SUB_MATH, status: 'Draft', createdAt: new Date() }]) },
      publishedResult: { findMany: vi.fn().mockResolvedValue([]) },
      resultComplaint: { findMany: vi.fn().mockResolvedValue([]) },
      studentMark: { findMany: vi.fn().mockResolvedValue([{ assessmentComponentId: 'c2', rawScore: 17, updatedAt: new Date() }]) },
    };
    const prelimSvc = new PreliminaryResultsService(prelimPrisma, {} as any, {} as any);
    const out = await prelimSvc.getPreliminaryResults({ userId: 'u-tx', actorCode: ActorCode.ACT_11, personId: 'p-tx' } as any);
    expect(out.examinations.map((e) => e.semester)).toEqual(['Semester 2']);
  });
});
