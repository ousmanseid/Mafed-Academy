/**
 * Real-PostgreSQL test: deleting a future academic year sends its students back and never loses school work.
 * Opt-in and isolated like bulk-progression.db.spec.ts (MAFED_TEST_DATABASE_URL on localhost only).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { BulkProgressionService } from '../../src/examinations/bulk-progression.service.js';
import { AcademicYearDeletionService, GOES_WITH_THE_YEAR, KEEPS_THE_YEAR } from '../../src/academics/academic-year-deletion.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('deleting a future academic year (isolated test DB)', () => {
  let prisma: PrismaService;
  let years: AcademicYearDeletionService;
  let bulk: BulkProgressionService;
  let registrar: { userId: string; actorCode: string };
  let from: string, g9: string, g10: string, sec9: string, subjectId: string;
  let next = 2180;

  const makeYear = (start: string, end: string) =>
    prisma.academicYear.create({ data: { code: `D${randomUUID().slice(0, 7)}`, name: `Year ${start}`, startDate: new Date(start), endDate: new Date(end), status: 'Active' } });
  /** A prepared future year: terms, sections, a course and a timetable. */
  async function future() {
    const y = next++;
    const { id } = await makeYear(`${y}-09-01`, `${y + 1}-07-01`);
    const term = await prisma.term.create({ data: { academicYearId: id, name: 'Semester 1', sequenceNo: 1, startDate: new Date(`${y}-09-01`), endDate: new Date(`${y + 1}-01-31`) } });
    const [a, b] = await Promise.all([g10, g9].map((gradeId) => prisma.section.create({ data: { academicYearId: id, gradeId, name: 'A', capacity: 40 } })));
    for (const gradeId of [g9, g10]) await prisma.curriculum.create({ data: { academicYearId: id, gradeId, subjectId, semester: 'Both', maxMarks: 100, weeklyPeriods: 4 } as any });
    await prisma.timetable.create({ data: { academicYearId: id, termId: term.id, versionNo: 1, gradeId: g10 } });
    return { id, sec10: a!.id, sec9: b!.id };
  }
  async function student(outcome: 'Pass' | 'Fail' = 'Pass') {
    const person = await prisma.person.create({ data: { firstName: 'Year', middleName: '', lastName: randomUUID().slice(0, 6), gender: 'Female', primaryPhone: '0900000000' } });
    const st = await prisma.student.create({ data: { personId: person.id, studentCode: `Y/${randomUUID().slice(0, 10)}`, enrolledByUserId: registrar.userId } });
    const enr = await prisma.studentEnrollment.create({ data: { studentId: st.id, academicYearId: from, gradeId: g9, sectionId: sec9, status: 'Active' } });
    const passed = outcome === 'Pass';
    const d = await prisma.annualAcademicDecision.create({
      data: {
        studentEnrollmentId: enr.id, studentId: st.id, academicYearId: from, gradeId: g9, sectionId: sec9, decisionOutcome: outcome, overallAnnualAverage: 81,
        status: passed ? 'Passed' : 'Failed', progressionStatus: passed ? 'EligibleForPromotion' : 'EligibleForRepeating',
      },
    });
    return { studentId: st.id, enrollmentId: enr.id, decisionId: d.id };
  }
  const move = (action: 'promote' | 'repeat', year: string, ...decisionIds: string[]) => bulk.run({ action, decisionIds, targetAcademicYearId: year }, registrar);
  const enrollmentIn = (studentId: string, academicYearId: string) => prisma.studentEnrollment.findFirst({ where: { studentId, academicYearId } });

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    years = new AcademicYearDeletionService(prisma, new AuditLogService(prisma as any));
    bulk = new BulkProgressionService(prisma);
    registrar = { userId: (await prisma.userAccount.findFirstOrThrow({ where: { status: 'Active' } })).id, actorCode: 'ACT-04' };
    g9 = (await prisma.grade.findFirstOrThrow({ where: { gradeNumber: 9, isActive: true } })).id;
    g10 = (await prisma.grade.findFirstOrThrow({ where: { gradeNumber: 10, isActive: true } })).id;
    subjectId = (await prisma.subject.findFirstOrThrow({ where: { isActive: true } })).id;
    from = (await makeYear('2179-09-01', '2180-07-01')).id;
    sec9 = (await prisma.section.create({ data: { academicYearId: from, gradeId: g9, name: 'A', capacity: 40 } })).id;
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  it('knows every table that refers to a year, an enrollment, a section or a term', async () => {
    const columns = await prisma.$queryRaw<Array<{ t: string; c: string }>>`
      SELECT c.table_name::text t, c.column_name::text c FROM information_schema.columns c JOIN information_schema.tables b USING (table_schema, table_name)
      WHERE c.table_schema = 'public' AND b.table_type = 'BASE TABLE' AND c.data_type = 'uuid'
        AND c.column_name ~ '(academic_year|enrollment|section|term|teacher_assignment)_id$'`;
    const known = new Set([...KEEPS_THE_YEAR, ...GOES_WITH_THE_YEAR].map(([t, c]) => `${t}.${c}`));
    // Written by the promotion itself and cleared by its undo.
    for (const c of ['progression_enrollment_id', 'target_academic_year_id', 'target_section_id']) known.add(`annual_academic_decision.${c}`);
    expect(columns.map((x) => `${x.t}.${x.c}`).filter((x) => !known.has(x))).toEqual([]);
  });

  it('sends promoted and repeating students back and removes the whole year', async () => {
    const year = await future();
    const [up, stays] = await Promise.all([student(), student('Fail')]);
    expect((await move('promote', year.id, up.decisionId)).succeeded).toBe(1);
    expect((await move('repeat', year.id, stays.decisionId)).succeeded).toBe(1);
    const students = await prisma.student.count();

    const plan = await years.preview(year.id);
    expect(plan).toMatchObject({ canDelete: true, reasons: [], sections: 2, courses: 2 });
    expect(plan.students).toHaveLength(2);
    await expect(years.delete(year.id, 1, registrar.userId)).rejects.toThrow(/just changed/);
    await years.delete(year.id, 2, registrar.userId);

    expect(await prisma.student.count()).toBe(students);
    for (const [s, status, progressionStatus] of [[up, 'Passed', 'EligibleForPromotion'], [stays, 'Failed', 'EligibleForRepeating']] as const) {
      expect(await enrollmentIn(s.studentId, from)).toMatchObject({ status: 'Active', sectionId: sec9 });
      const d = await prisma.annualAcademicDecision.findUniqueOrThrow({ where: { id: s.decisionId } });
      expect(d).toMatchObject({ status, progressionStatus, progressionEnrollmentId: null, targetAcademicYearId: null, targetSectionId: null });
      expect(Number(d.overallAnnualAverage)).toBe(81);
    }
    for (const [table, column] of [...KEEPS_THE_YEAR, ...GOES_WITH_THE_YEAR].filter(([, c]) => /academic_year_id$/.test(c))) {
      const [{ n }] = (await prisma.$queryRawUnsafe(`SELECT count(*)::int n FROM "${table}" WHERE "${column}" = $1::uuid`, year.id)) as any;
      expect([table, n]).toEqual([table, 0]);
    }
    expect(await prisma.academicYear.findUnique({ where: { id: year.id } })).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'DELETE', targetId: year.id } })).toBe(1);

    // The same student can be promoted again, into another year.
    const again = await future();
    expect((await move('promote', again.id, up.decisionId)).succeeded).toBe(1);
  });

  it('refuses a year that has begun, the current year, and an unknown year', async () => {
    const begun = await makeYear('1990-09-01', '1991-07-01');
    await expect(years.delete(begun.id, 0, registrar.userId)).rejects.toThrow(/already begun/);
    const current = await future();
    const before = await prisma.academicYear.findMany({ where: { isCurrent: true }, select: { id: true } });
    await prisma.academicYear.updateMany({ data: { isCurrent: false } });
    await prisma.academicYear.update({ where: { id: current.id }, data: { isCurrent: true } });
    await expect(years.delete(current.id, 0, registrar.userId)).rejects.toThrow(/current year/);
    await prisma.academicYear.update({ where: { id: current.id }, data: { isCurrent: false } });
    await prisma.academicYear.updateMany({ where: { id: { in: before.map((y) => y.id) } }, data: { isCurrent: true } });
    await expect(years.preview(randomUUID())).rejects.toThrow(/no longer exists/);
  });

  it('refuses a year with school work or with students who have no earlier year, and changes nothing', async () => {
    const year = await future();
    const s = await student();
    await move('promote', year.id, s.decisionId);
    const enr = (await enrollmentIn(s.studentId, year.id))!;
    const mark = await prisma.attendanceRecord.create({
      data: { studentEnrollmentId: enr.id, sectionId: enr.sectionId!, attendanceDate: new Date('2181-10-01'), status: 'Present', recordedByUserId: registrar.userId } as any,
    });
    expect(mark.id).toBeTruthy();
    await expect(years.delete(year.id, 1, registrar.userId)).rejects.toThrow(/1 attendance records/);
    expect(await enrollmentIn(s.studentId, year.id)).toMatchObject({ status: 'Active' });

    const other = await future();
    const direct = await student();
    await prisma.studentEnrollment.create({ data: { studentId: direct.studentId, academicYearId: other.id, gradeId: g10, sectionId: other.sec10, status: 'Active' } });
    await expect(years.delete(other.id, 1, registrar.userId)).rejects.toThrow(/registered directly/);
    expect(await prisma.academicYear.count({ where: { id: { in: [year.id, other.id] } } })).toBe(2);
  });

  it('never leaves a student in a year deleted at the same moment', async () => {
    const year = await future();
    const s = await student();
    await Promise.allSettled([years.delete(year.id, 0, registrar.userId), move('promote', year.id, s.decisionId)]);
    const exists = Boolean(await prisma.academicYear.findUnique({ where: { id: year.id } }));
    expect(Boolean(await enrollmentIn(s.studentId, year.id))).toBe(exists);
    const d = await prisma.annualAcademicDecision.findUniqueOrThrow({ where: { id: s.decisionId } });
    expect(d.status).toBe(exists ? 'Promoted' : 'Passed');
  });
});
