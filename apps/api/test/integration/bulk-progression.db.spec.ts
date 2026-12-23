/**
 * Real-PostgreSQL test: bulk promotion and repeating, and the one-register-per-grade-and-year rule.
 * Opt-in and isolated like payment-allocation.db.spec.ts (MAFED_TEST_DATABASE_URL on localhost only).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { BulkProgressionService } from '../../src/examinations/bulk-progression.service.js';
import { ResultRegisterService } from '../../src/examinations/result-register.service.js';
import { YearResultsService } from '../../src/examinations/year-results.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('bulk progression (isolated test DB)', () => {
  let prisma: PrismaService;
  let bulk: BulkProgressionService;
  let registers: ResultRegisterService;
  const tag = randomUUID().slice(0, 6);
  const caller = { userId: randomUUID(), actorCode: 'ACT-04' };
  let from: string, to: string, g9: string, g10: string, secA9: string, secA10: string, secB10: string, secA9next: string, subject: string;

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    bulk = new BulkProgressionService(prisma);
    registers = new ResultRegisterService(prisma, new YearResultsService(prisma));
    const year = (code: string, y: number) =>
      prisma.academicYear.create({ data: { code, name: code, startDate: new Date(`${y}-09-01`), endDate: new Date(`${y + 1}-07-01`), status: 'Planned' } });
    from = (await year(`A${tag}`, 2040)).id;
    to = (await year(`B${tag}`, 2041)).id;
    g9 = (await prisma.grade.findFirstOrThrow({ where: { gradeNumber: 9 } })).id;
    g10 = (await prisma.grade.findFirstOrThrow({ where: { gradeNumber: 10 } })).id;
    const section = async (academicYearId: string, gradeId: string, name: string, capacity: number) =>
      (await prisma.section.create({ data: { academicYearId, gradeId, name, capacity } })).id;
    secA9 = await section(from, g9, 'A', 50);
    secA10 = await section(to, g10, 'A', 2);
    secB10 = await section(to, g10, 'B', 2);
    secA9next = await section(to, g9, 'A', 50);
    subject = (await prisma.subject.findFirstOrThrow({ where: { isActive: true } })).id;
    for (const gradeId of [g9, g10]) {
      await prisma.curriculum.create({ data: { academicYearId: to, gradeId, subjectId: subject, semester: 'Both', maxMarks: 100, weeklyPeriods: 4 } as any });
    }
  });
  afterAll(() => prisma?.$disconnect());

  async function student(outcome: 'Pass' | 'Fail' | 'Pending') {
    const person = await prisma.person.create({ data: { firstName: 'Bulk', middleName: '', lastName: randomUUID().slice(0, 6), gender: 'Female', primaryPhone: '0900000000' } });
    const st = await prisma.student.create({ data: { personId: person.id, studentCode: `B/${randomUUID().slice(0, 10)}`, enrolledByUserId: caller.userId } });
    const enr = await prisma.studentEnrollment.create({ data: { studentId: st.id, academicYearId: from, gradeId: g9, sectionId: secA9, status: 'Active' } });
    const d = await prisma.annualAcademicDecision.create({
      data: {
        studentEnrollmentId: enr.id, studentId: st.id, academicYearId: from, gradeId: g9, sectionId: secA9, decisionOutcome: outcome,
        status: outcome === 'Pass' ? 'Passed' : outcome === 'Fail' ? 'Failed' : 'Pending',
      },
    });
    return { studentId: st.id, enrollmentId: enr.id, decisionId: d.id };
  }

  it('promotes who passed, reports the rest, fills the same-name section first and never twice', async () => {
    const passed = await Promise.all(Array.from({ length: 5 }, () => student('Pass')));
    const failed = await student('Fail');
    const pending = await student('Pending');
    const ids = [...passed, failed, pending].map((s) => s.decisionId);
    const [one, two] = await Promise.all([
      bulk.run({ action: 'promote', decisionIds: ids, targetAcademicYearId: to }, caller),
      bulk.run({ action: 'promote', decisionIds: ids, targetAcademicYearId: to }, caller),
    ]);
    // Four seats exist: four students are saved exactly once across both simultaneous requests.
    expect(one.succeeded + two.succeeded).toBe(4);
    const next = await prisma.studentEnrollment.findMany({ where: { academicYearId: to, gradeId: g10 }, include: { courseRegistrations: true } });
    expect(next).toHaveLength(4);
    expect(next.filter((e) => e.sectionId === secA10)).toHaveLength(2);
    expect(next.filter((e) => e.sectionId === secB10)).toHaveLength(2);
    for (const e of next) expect(e.courseRegistrations.map((r) => r.semester).sort()).toEqual(['Semester 1', 'Semester 2']);
    const winner = one.succeeded ? one : two;
    expect(winner.results.find((r) => r.decisionId === failed.decisionId)?.reason).toMatch(/did not meet/);
    expect(winner.results.find((r) => r.decisionId === pending.decisionId)?.reason).toMatch(/not complete/);
    expect(winner.results.some((r) => /full/.test(r.reason ?? ''))).toBe(true);
    const source = await prisma.studentEnrollment.findMany({ where: { id: { in: passed.map((p) => p.enrollmentId) } } });
    expect(source.filter((e) => e.status === 'Completed')).toHaveLength(4);
    expect(source.filter((e) => e.status === 'Active')).toHaveLength(1);
  });

  it('repeats the same grade in the next year and keeps the old enrollment and decision', async () => {
    const s = await student('Fail');
    const out = await bulk.run({ action: 'repeat', decisionIds: [s.decisionId], targetAcademicYearId: to }, caller);
    expect(out.results[0]).toMatchObject({ success: true, outcome: 'Repeating', sectionName: 'A' });
    const [old, next] = await prisma.studentEnrollment.findMany({ where: { studentId: s.studentId }, orderBy: { enrolledAt: 'asc' } });
    expect(old).toMatchObject({ id: s.enrollmentId, status: 'Completed', gradeId: g9, academicYearId: from });
    expect(next).toMatchObject({ status: 'Repeating', gradeId: g9, academicYearId: to, sectionId: secA9next });
  });

  it('keeps one register per grade and year, newest first', async () => {
    const list = await registers.list();
    const mine = list.filter((r) => [from, to].includes(r.academicYearId));
    expect(mine.map((r) => r.academicYearId)).toEqual([to, to, from]);
    const read = await registers.read({ academicYearId: from, gradeId: g9, outcome: 'Fail' });
    expect(read.register?.academicYearId).toBe(from);
    expect(read.rows.length).toBe(read.summary!.failed);
    expect(read.rows.every((r) => r.outcome === 'Fail')).toBe(true);
    await expect(registers.read({ gradeId: g10 }, { gradeIds: [g9] })).rejects.toThrow(/not assigned/);
  });
});
