import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { bumpSyncEpoch } from '../../src/common/sync-epoch.js';
import { AcademicProgressionService } from '../../src/examinations/academic-progression.service.js';
import { YearResultsService } from '../../src/examinations/year-results.service.js';
import { ResultRegisterService } from '../../src/examinations/result-register.service.js';
import { priorYearDecision, assertMayEnterGrade } from '../../src/examinations/next-grade-guard.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { InstitutionalMetricsService } from '../../src/reports/institutional-metrics.service.js';
import { DirectorOpsService } from '../../src/director-ops/director-ops.service.js';
import { GuardianManagementService } from '../../src/parents/guardian-management.service.js';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';
import { AcademicRecordsService } from '../../src/portals/academic-records.service.js';

/** The official promotion rule and the annual averages on a real database. Runs only with MAFED_TEST_DATABASE_URL. */
const TEST_URL = process.env.MAFED_TEST_DATABASE_URL;

describe.skipIf(!TEST_URL)('promotion rule on real published results', () => {
  let prisma: PrismaService;
  let progression: AcademicProgressionService;
  let years: YearResultsService;
  let records: AcademicRecordsService;
  let caller: { userId: string; actorCode: string };
  let year: string;
  let grade: string;
  let subject: { math: string; english: string; physics: string };
  const tag = randomUUID().slice(0, 5);
  const start = new Date('2060-09-01');
  const terms: string[] = [];
  const pubs: string[] = [];
  const students: Record<string, { id: string; enrollment: string }> = {};

  /** [semester 1, semester 2] per subject; a transferred student's Semester 1 comes from the previous school. */
  const add = async (key: string, marks: Partial<Record<keyof typeof subject, [number | null, number]>>, transfer = false) => {
    const person = await prisma.person.create({ data: { firstName: tag, middleName: 'T', lastName: key, gender: 'Female', dateOfBirth: new Date('2044-01-01'), primaryPhone: '0900000000' } as any });
    const student = await prisma.student.create({ data: { personId: person.id, studentCode: `P/${randomUUID().slice(0, 10)}`, enrolledByUserId: caller.userId, currentLifecycleStatus: 'Active' } });
    const e = await prisma.studentEnrollment.create({ data: { studentId: student.id, academicYearId: year, gradeId: grade, status: 'Active', admissionSemester: transfer ? 2 : 1, enrolledAt: start } });
    const entries = Object.entries(marks) as Array<[keyof typeof subject, [number | null, number]]>;
    for (const n of transfer ? [2] : [1, 2]) {
      await prisma.studentCourseRegistration.createMany({ data: entries.map(([k]) => ({ studentId: student.id, studentEnrollmentId: e.id, academicYearId: year, gradeId: grade, subjectId: subject[k], semester: `Semester ${n}` })) });
      await prisma.publishedResult.createMany({ data: entries.map(([k, m]) => ({ resultPublicationId: pubs[n - 1]!, studentEnrollmentId: e.id, subjectId: subject[k], finalScore: m[n - 1]! })) });
    }
    students[key] = { id: student.id, enrollment: e.id };
  };
  const previous = (key: string, marks: Partial<Record<keyof typeof subject, number>>, rank: string) =>
    prisma.studentAcademicRecord.create({
      data: {
        studentId: students[key]!.id, academicYearId: year, academicYear: `${tag} 2060`, gradeId: grade, grade: 'Grade 10', schoolName: 'Earlier School', sourceType: 'TransferHistorical', semester: 'Semester 1', semesterRank: rank,
        subjectsJson: Object.entries(marks).map(([k, score]) => ({ subjectId: subject[k as 'math'], subjectName: k, score, maxMarks: 100 })), totalMarks: 152, maxTotalMarks: 200, averageMarks: 76,
      },
    });
  const decision = (key: string) => prisma.annualAcademicDecision.findUniqueOrThrow({ where: { studentEnrollmentId: students[key]!.enrollment } });

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    progression = new AcademicProgressionService(prisma, audit);
    years = new YearResultsService(prisma);
    records = new AcademicRecordsService(prisma, audit, {} as any, undefined, progression);
    const role = await prisma.userRole.findFirstOrThrow({ where: { revokedAt: null, role: { code: 'ACT-04' } } });
    caller = { userId: role.userId, actorCode: 'ACT-04' };
    grade = (await prisma.grade.findFirstOrThrow({ where: { name: 'Grade 10' } })).id;
    const all = await prisma.subject.findMany({ where: { isActive: true } });
    const find = (re: RegExp) => all.find((s) => re.test(s.name))!.id;
    subject = { math: find(/^math/i), english: find(/^english/i), physics: find(/^physics/i) };
    year = (await prisma.academicYear.create({ data: { code: `${tag}2060`, name: `${tag} 2060`, startDate: start, endDate: new Date('2061-07-01'), status: 'Planned' } })).id;
    for (const n of [1, 2]) {
      terms.push((await prisma.term.create({ data: { academicYearId: year, name: `Semester ${n}`, sequenceNo: n, startDate: start, endDate: new Date('2061-07-01') } })).id);
      const exam = await prisma.examination.create({ data: { academicYearId: year, termId: terms[n - 1]!, gradeId: grade, name: `${tag} S${n}`, examWindowStart: start, examWindowEnd: start, status: 'Closed' } });
      pubs.push((await prisma.resultPublication.create({ data: { examinationId: exam.id, gradeId: grade, publishedByUserId: caller.userId } })).id);
    }
    await add('transfer', { math: [null, 92], physics: [null, 84.5] }, true);
    await add('lowEnglish', { math: [90, 90], physics: [90, 90], english: [30, 40] });
    await add('mathFifty', { math: [50, 50], physics: [100, 100] });
    await add('overallFifty', { math: [75, 75], physics: [25, 25] });
    await add('semesterTwoStar', { math: [60, 98], physics: [60, 98] });
    bumpSyncEpoch('results');
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  it('decides on Mathematics and the overall average only, both above 50', async () => {
    await progression.evaluateAcademicYearGrade(year, grade);
    expect(await decision('lowEnglish')).toMatchObject({ decisionOutcome: 'Pass', status: 'Passed', progressionStatus: 'EligibleForPromotion', progressionEnrollmentId: null, englishPassed: null });
    expect(await decision('mathFifty')).toMatchObject({ decisionOutcome: 'Fail', mathPassed: false, overallPassed: true });
    expect(((await decision('mathFifty')).failedSubjectIdsJson as any[]).map((s) => s.subjectId)).toEqual([subject.math]);
    expect(await decision('overallFifty')).toMatchObject({ decisionOutcome: 'Fail', mathPassed: true, overallPassed: false });
    // The previous school's marks are not entered yet: Semester 2 is never the annual average.
    expect(await decision('transfer')).toMatchObject({ decisionOutcome: 'Pending', overallAnnualAverage: null });
  });

  it('averages a transferred student over both semesters, the same for every reader, and ranks on the annual average', async () => {
    const record = await previous('transfer', { math: 77, physics: 75 }, '4 / 38');
    const before = JSON.stringify(await prisma.publishedResult.findMany({ where: { studentEnrollmentId: students.transfer!.enrollment }, orderBy: { id: 'asc' } }));
    await progression.reevaluateStudent(students.transfer!.id, caller.userId);
    bumpSyncEpoch('results');

    const d = await decision('transfer');
    expect([Number(d.mathAnnualAverage), Number(d.overallAnnualAverage), d.decisionOutcome]).toEqual([84.5, 82.13, 'Pass']);

    const table = await years.build(year, grade, false);
    const row = table.students.find((r) => r.enrollmentId === students.transfer!.enrollment)!;
    expect(Object.fromEntries(row.subjects.map((s) => [s.subjectId, [s.s1.value, s.s2.value, s.average]]))).toEqual({ [subject.math]: [77, 92, 84.5], [subject.physics]: [75, 84.5, 79.75] });
    expect([row.semester1.average, row.semester2.average, row.yearly.average]).toEqual([76, 88.25, 82.13]);
    expect(row.semester1).toMatchObject({ gradeRank: null, previousSchool: { schoolName: 'Earlier School', rank: '4 / 38' } });
    // Semester 2 alone: semesterTwoStar 98, transfer 88.25. Annual: transfer 82.13, semesterTwoStar 79.
    const star = table.students.find((r) => r.enrollmentId === students.semesterTwoStar!.enrollment)!;
    expect([star.semester2.gradeRank, row.semester2.gradeRank]).toEqual([1, 2]);
    expect([row.yearly.gradeRank, row.yearly.sectionRank, star.yearly.gradeRank]).toEqual([1, 1, 2]);

    // Registrar and staff register, transcript and the student's own page read the same values.
    const register = await new ResultRegisterService(prisma, years).read({ academicYearId: year, gradeId: grade });
    expect(register.rows.find((r) => r.enrollmentId === row.enrollmentId)).toMatchObject({ outcome: 'Pass', promotionStatus: 'EligibleForPromotion', yearly: { average: 82.13, gradeRank: 1 } });
    const own = await years.forStudentAll(students.transfer!.id);
    expect(own.registers[0]).toMatchObject({ table: { student: { yearly: { average: 82.13 } } }, annualDecision: { decisionOutcome: 'Pass', overallAnnualAverage: 82.13 } });
    const transcript = await new StudentAcademicResultsService(prisma, years).getTranscript(students.transfer!.id);
    expect(transcript.years[0]).toMatchObject({ annualAverage: 82.13, outcome: 'Pass', averageBasis: 'with_previous_school' });

    // Nothing that was entered has changed.
    expect(JSON.stringify(await prisma.publishedResult.findMany({ where: { studentEnrollmentId: students.transfer!.enrollment }, orderBy: { id: 'asc' } }))).toBe(before);
    expect(await prisma.studentAcademicRecord.findUnique({ where: { id: record.id } })).toEqual(record);
  });

  it('decides again when the previous school record is removed', async () => {
    const record = await prisma.studentAcademicRecord.findFirstOrThrow({ where: { studentId: students.transfer!.id } });
    await records.deleteStudentPreviousRecord(students.transfer!.id, record.id, caller);
    expect(await decision('transfer')).toMatchObject({ decisionOutcome: 'Pending', status: 'Pending' });
  });

  it('refreshes decisions made under the old rule, but never a confirmed one', async () => {
    const old = { decisionOutcome: 'Fail', status: 'Failed', progressionStatus: 'EligibleForRepeating', englishPassed: false, calculationDetailsJson: [{ subjectId: subject.math }] };
    await prisma.annualAcademicDecision.update({ where: { studentEnrollmentId: students.lowEnglish!.enrollment }, data: old });
    await prisma.annualAcademicDecision.update({ where: { studentEnrollmentId: students.mathFifty!.enrollment }, data: { ...old, decisionOutcome: 'Pass', status: 'Promoted', progressionStatus: 'Promoted' } });
    await progression.refreshOutdatedDecisions();
    expect(await decision('lowEnglish')).toMatchObject({ decisionOutcome: 'Pass', status: 'Passed' });
    expect(await decision('mathFifty')).toMatchObject({ decisionOutcome: 'Pass', status: 'Promoted' });
    expect(await progression.refreshOutdatedDecisions()).toBe(0);
  });

  it('lets only a promoted student register for a higher grade', async () => {
    const next = new Date('2061-09-01');
    const failed = await priorYearDecision(prisma, students.overallFifty!.id, next);
    expect(() => assertMayEnterGrade(failed, 11)).toThrow(/not promoted/);
    expect(() => assertMayEnterGrade(failed, 10)).not.toThrow();
    const undecided = await priorYearDecision(prisma, students.transfer!.id, next);
    expect(() => assertMayEnterGrade(undecided, 11)).toThrow(/no promotion decision/);
    const passed = await priorYearDecision(prisma, students.lowEnglish!.id, next);
    expect(() => assertMayEnterGrade(passed, 11)).not.toThrow();
  });

  it('confirming a Semester 1 admission restores only courses the grade still teaches, and keeps the annual rank', async () => {
    const star = students.semesterTwoStar!;
    await prisma.curriculum.createMany({ data: [['math', true], ['physics', true], ['english', false]].map(([k, isActive]) => ({ academicYearId: year, gradeId: grade, subjectId: subject[k as 'math'], semester: 'Both', maxMarks: 100, weeklyPeriods: 3, isActive: isActive as boolean })) as any });
    await prisma.studentCourseRegistration.create({ data: { studentId: star.id, studentEnrollmentId: star.enrollment, academicYearId: year, gradeId: grade, subjectId: subject.english, semester: 'Semester 1', status: 'Dropped' } });
    await prisma.studentCourseRegistration.updateMany({ where: { studentEnrollmentId: star.enrollment, subjectId: subject.physics, semester: 'Semester 1' }, data: { status: 'Dropped' } });
    await records.setAdmissionSemester(star.id, 1, caller);
    const open = await prisma.studentCourseRegistration.findMany({ where: { studentEnrollmentId: star.enrollment, semester: 'Semester 1', status: 'Registered' }, select: { subjectId: true } });
    expect(open.map((r) => r.subjectId).sort()).toEqual([subject.math, subject.physics].sort());
    bumpSyncEpoch('results');
    const row = (await years.build(year, grade, false)).students.find((r) => r.enrollmentId === star.enrollment)!;
    expect(row.yearly).toMatchObject({ average: 79, gradeRank: expect.any(Number) });
  });

  it('refuses the registration itself, not only the check', async () => {
    const next = await prisma.academicYear.create({ data: { code: `${tag}2061`, name: `${tag} 2061`, startDate: new Date('2061-09-01'), endDate: new Date('2062-07-01'), status: 'Planned' } });
    const grade11 = await prisma.grade.findFirstOrThrow({ where: { name: 'Grade 11' } });
    const workflow = new EnrollmentWorkflowService(prisma, new AuditLogService(prisma), {} as any, {} as any);
    await expect(workflow.enrollStudentAdditionalYear(students.overallFifty!.id, { academicYearId: next.id, gradeId: grade11.id, gradeLevel: 'Grade 11' }, caller)).rejects.toThrow(/not promoted/);
    expect(await prisma.studentEnrollment.count({ where: { studentId: students.overallFifty!.id } })).toBe(1);
  });

  it('gives the Director and the guardian the same decisions and averages', async () => {
    const director = new (DirectorOpsService as any)(prisma, new AuditLogService(prisma), new InstitutionalMetricsService(prisma));
    const analytics = await director.getAnalytics(year);
    const count = async (outcome: string) => prisma.annualAcademicDecision.count({ where: { academicYearId: year, gradeId: grade, decisionOutcome: outcome } });
    expect(analytics.gradeDistribution.find((g: any) => g.gradeName === 'Grade 10')).toMatchObject({
      promotedCount: await count('Pass'), notPromotedCount: await count('Fail'), undecidedCount: await count('Pending'),
    });
    // Guardian access reads the whole link: every column of the model must exist in the database.
    await prisma.parentStudentLink.findFirst({ where: { studentId: students.transfer!.id } });
    const guardian = new (GuardianManagementService as any)(prisma, null, null, null, null, undefined, undefined, years);
    const enrollment = (key: string) => prisma.studentEnrollment.findUniqueOrThrow({ where: { id: students[key]!.enrollment } });
    expect(await guardian.wardStanding(await enrollment('semesterTwoStar'))).toMatchObject({ average: 79, label: 'Annual average' });
    // No previous-school marks (removed above): the semester is named, never shown as the annual average.
    expect(await guardian.wardStanding(await enrollment('transfer'))).toMatchObject({ average: 88.25, label: 'Semester 2 average' });
  });
});
