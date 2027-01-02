/** Real-PostgreSQL test of opening and closing a semester's mark entry for many grades. Opt-in like student-exit.db.spec.ts. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { ExaminationSetupService } from '../../src/examinations/examination-setup.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('mark entry of a semester (isolated test DB)', () => {
  let prisma: PrismaService;
  let setup: ExaminationSetupService;
  let userId: string;
  let year: string;
  let gradeIds: string[];
  const tag = randomUUID().slice(0, 5);
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  const exams = (where: object = {}) => prisma.examination.findMany({ where: { academicYearId: year, ...where }, include: { entryWindows: true, assessmentComponents: true } });

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    setup = new ExaminationSetupService(prisma, new AuditLogService(prisma));
    userId = (await prisma.userRole.findFirstOrThrow({ where: { revokedAt: null, role: { code: 'ACT-04' } } })).userId;
    const row = await prisma.academicYear.create({ data: { code: tag, name: `${tag} 2030`, startDate: new Date('2030-09-01'), endDate: new Date('2031-07-01'), status: 'Planned' } });
    year = row.id;
    for (const n of [1, 2]) await prisma.term.create({ data: { academicYearId: year, name: `Semester ${n}`, sequenceNo: n, startDate: new Date('2030-09-01'), endDate: new Date('2031-07-01') } });
    gradeIds = (await prisma.grade.findMany({ where: { isActive: true, gradeNumber: { in: [9, 10, 11, 12] } }, orderBy: { gradeNumber: 'asc' } })).map((g) => g.id);
    const subjects = await prisma.subject.findMany({ where: { isActive: true }, take: 2 });
    // Grade 12 has no subjects this year.
    await prisma.curriculum.createMany({ data: gradeIds.slice(0, 3).flatMap((gradeId) => subjects.map((s) => ({ academicYearId: year, gradeId, subjectId: s.id, weeklyPeriods: 3 }))) });
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  it('opens all grades once per semester, closes them, and opens again only with a reason', async () => {
    const open = (over: object = {}) => setup.setSemesterEntry({ academicYearId: year, semester: 1, gradeIds, action: 'open', opensAt: inDays(0), closesAt: inDays(14), ...over }, userId);
    const both = await Promise.all([open(), open()]);
    for (const r of both[0]!.results.slice(3)) expect(r).toMatchObject({ done: false, outcome: expect.stringMatching(/No subjects/) });
    const first = await exams();
    expect(first).toHaveLength(3);
    for (const e of first) {
      expect(e.status).toBe('Active');
      expect(e.name).toMatch(/^Grade \d+ – Semester 1 – /);
      expect(e.entryWindows.map((w) => w.category).sort()).toEqual(['assignment', 'final', 'test']);
      expect(e.assessmentComponents.reduce((s, c) => s + Number(c.maxScore), 0)).toBe(200);
    }
    // A later end while it is open needs no reason.
    expect((await open({ closesAt: inDays(20) })).results.filter((r) => r.done)).toHaveLength(3);

    const close = () => setup.setSemesterEntry({ academicYearId: year, semester: 1, gradeIds: gradeIds.slice(0, 2), action: 'close' }, userId);
    expect((await close()).results.every((r) => r.done)).toBe(true);
    expect((await close()).results.every((r) => !r.done)).toBe(true);
    await expect(open()).rejects.toMatchObject({ subCode: 'REASON_REQUIRED' });
    expect((await open({ reason: 'A mark was wrong' })).results.filter((r) => r.done)).toHaveLength(3);

    expect((await open({ semester: 2, assessments: ['test', 'final'] })).results.filter((r) => r.done)).toHaveLength(3);
    expect(await exams()).toHaveLength(6);
    // A third one for a grade is refused.
    await expect(setup.create({ academicYearId: year, termId: first[0]!.termId, gradeId: first[0]!.gradeId, name: 'Another one', examWindowStart: inDays(0), examWindowEnd: inDays(3) }, userId)).rejects.toMatchObject({ subCode: 'SEMESTER_ENTRY_EXISTS' });

    await prisma.examination.updateMany({ where: { id: first[0]!.id }, data: { status: 'Closed' } });
    await expect(open({ gradeIds: [first[0]!.gradeId] })).rejects.toMatchObject({ subCode: 'REASON_REQUIRED' });
    expect((await open({ gradeIds: [first[0]!.gradeId], reason: 'The Director asked for it' })).results[0]!.done).toBe(true);
    expect((await prisma.auditLog.findMany({ where: { targetId: first[0]!.id, action: 'MARK_ENTRY_REOPENED' } }))).toHaveLength(1);
    await expect(open({ closesAt: inDays(-1), opensAt: inDays(-2) })).rejects.toThrow(/future/);
  }, 60_000);
});
