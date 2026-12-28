/**
 * Real-PostgreSQL test: students choose their stream, and promotion follows that choice only.
 * Opt-in and isolated like bulk-progression.db.spec.ts (MAFED_TEST_DATABASE_URL on localhost only).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { BulkProgressionService } from '../../src/examinations/bulk-progression.service.js';
import { AcademicProgressionService } from '../../src/examinations/academic-progression.service.js';
import { StreamChoiceService } from '../../src/examinations/stream-choice.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('stream choice (isolated test DB)', () => {
  let prisma: PrismaService;
  let choices: StreamChoiceService;
  let bulk: BulkProgressionService;
  let single: AcademicProgressionService;
  const tag = randomUUID().slice(0, 6);
  let registrar: { userId: string; actorCode: string };
  let from: string, to: string, g10: string, g11: string, sec10: string, secN: string, secS: string, natural: string, social: string;

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma as any);
    choices = new StreamChoiceService(prisma, audit);
    bulk = new BulkProgressionService(prisma);
    single = new AcademicProgressionService(prisma, audit);
    registrar = { userId: (await prisma.userAccount.findFirstOrThrow({ where: { status: 'Active' } })).id, actorCode: 'ACT-04' };
    const year = (code: string, y: number) =>
      prisma.academicYear.create({ data: { code, name: code, startDate: new Date(`${y}-09-01`), endDate: new Date(`${y + 1}-07-01`), status: 'Planned' } });
    from = (await year(`S${tag}`, 2170)).id;
    to = (await year(`T${tag}`, 2171)).id;
    g10 = (await prisma.grade.findFirstOrThrow({ where: { gradeNumber: 10 } })).id;
    // Old test copies hold extra Grade 11 rows without streams; the school has one.
    await prisma.grade.updateMany({ where: { gradeNumber: 11, requiresStream: false }, data: { isActive: false } });
    const eleven = await prisma.grade.findFirstOrThrow({ where: { gradeNumber: 11, requiresStream: true }, include: { streamGrades: { include: { stream: true } } } });
    g11 = eleven.id;
    natural = eleven.streamGrades.find((s) => /natural/i.test(s.stream.name))!.streamId;
    social = eleven.streamGrades.find((s) => /social/i.test(s.stream.name))!.streamId;
    const section = async (academicYearId: string, gradeId: string, name: string, streamId?: string) =>
      (await prisma.section.create({ data: { academicYearId, gradeId, name, capacity: 40, streamId } })).id;
    sec10 = await section(from, g10, 'A');
    secN = await section(to, g11, 'A', natural);
    secS = await section(to, g11, 'B', social);
    const [one, two] = await prisma.subject.findMany({ where: { isActive: true }, take: 2 });
    for (const [streamId, subjectId] of [[natural, one!.id], [social, two!.id]]) {
      await prisma.curriculum.create({ data: { academicYearId: to, gradeId: g11, streamId, subjectId, semester: 'Both', maxMarks: 100, weeklyPeriods: 4 } as any });
    }
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  async function student(account = true, outcome: 'Pass' | 'Fail' = 'Pass') {
    const person = await prisma.person.create({ data: { firstName: 'Stream', middleName: '', lastName: randomUUID().slice(0, 6), gender: 'Female', primaryPhone: '0900000000' } });
    const user = account
      ? await prisma.userAccount.create({ data: { personId: person.id, username: `s${randomUUID().slice(0, 12)}`, passwordHash: 'x', status: 'Active' } as any })
      : null;
    const st = await prisma.student.create({ data: { personId: person.id, studentCode: `S/${randomUUID().slice(0, 10)}`, enrolledByUserId: registrar.userId } });
    const enr = await prisma.studentEnrollment.create({ data: { studentId: st.id, academicYearId: from, gradeId: g10, sectionId: sec10, status: 'Active' } });
    const d = await prisma.annualAcademicDecision.create({
      data: { studentEnrollmentId: enr.id, studentId: st.id, academicYearId: from, gradeId: g10, sectionId: sec10, decisionOutcome: outcome, status: outcome === 'Pass' ? 'Passed' : 'Failed' },
    });
    return { studentId: st.id, code: st.studentCode, decisionId: d.id, session: { userId: user?.id ?? '', actorCode: 'ACT-11' } as any };
  }
  const placed = (studentId: string) => prisma.studentEnrollment.findFirst({ where: { studentId, academicYearId: to }, include: { courseRegistrations: true } });

  it('puts each student in the stream they chose, and leaves who has not chosen', async () => {
    const [n, s, none] = await Promise.all([student(), student(), student()]);
    await choices.choose(n.session, social);
    await choices.choose(n.session, natural);
    expect(await choices.choose(s.session, social)).toMatchObject({ choice: { streamId: social, byStudent: true, canChoose: true } });
    // The Registrar's own stream is ignored.
    const out = await bulk.run({ action: 'promote', decisionIds: [n, s, none].map((x) => x.decisionId), targetAcademicYearId: to, targetStreamId: natural }, registrar);
    expect(out.succeeded).toBe(2);
    expect(out.results.find((r) => r.decisionId === none.decisionId)?.reason).toMatch(/has not chosen a stream/);
    expect(await placed(n.studentId)).toMatchObject({ streamId: natural, sectionId: secN });
    expect(await placed(s.studentId)).toMatchObject({ streamId: social, sectionId: secS });
    expect((await placed(s.studentId))!.courseRegistrations).toHaveLength(2);
    expect(await placed(none.studentId)).toBeNull();
    // Promoted: the choice is closed.
    expect(await choices.read(n.session)).toEqual({ choice: null });
    await expect(choices.choose(n.session, social)).rejects.toThrow(/no stream to choose/);
  });

  it('follows the choice when one student is promoted alone', async () => {
    const s = await student();
    const go = (targetSectionId: string) => single.confirmPromotion(s.decisionId, { targetAcademicYearId: to, targetSectionId, targetStreamId: natural }, registrar);
    await expect(go(secN)).rejects.toThrow(/has not chosen a stream/);
    await choices.choose(s.session, social);
    await expect(go(secN)).rejects.toThrow(/other stream/);
    await go(secS);
    expect(await placed(s.studentId)).toMatchObject({ streamId: social, sectionId: secS });
  });

  it('lets the Registrar record only for a student without an account', async () => {
    const [online, offline] = await Promise.all([student(), student(false)]);
    await expect(choices.recordFor(online.decisionId, natural, registrar)).rejects.toThrow(/chooses the stream in the student portal/);
    await choices.recordFor(offline.decisionId, natural, registrar);
    const row = (await single.getProgressionWorkspace({ academicYearId: from, gradeId: g10 })).eligibleForPromotion.find((r) => r.id === offline.decisionId);
    expect(row).toMatchObject({ hasAccount: false, streamChoice: { streamId: natural, byStudent: false } });
    expect(await prisma.auditLog.count({ where: { action: 'STREAM_CHOICE_RECORDED', targetId: offline.decisionId } })).toBe(1);
  });

  it('gives the portals plain numbers for the annual result', async () => {
    const s = await student();
    await prisma.annualAcademicDecision.update({ where: { id: s.decisionId }, data: { mathAnnualAverage: 79.75, overallAnnualAverage: 81 } });
    const sent = JSON.parse(JSON.stringify((await single.getStudentProgression(s.session)).decision));
    expect(sent).toMatchObject({ mathAnnualAverage: 79.75, overallAnnualAverage: 81, failedSubjects: [], blockingReasons: [], supplementaryExams: [] });
  });

  it('refuses other people, other streams and students who did not pass', async () => {
    const [a, b, failed] = await Promise.all([student(), student(), student(true, 'Fail')]);
    await expect(choices.read(a.session, b.studentId)).rejects.toThrow(/only see their own/);
    await expect(choices.read({ userId: a.session.userId, actorCode: 'ACT-12' } as any, a.studentId)).rejects.toThrow(/guardian link/);
    await expect(choices.choose({ userId: a.session.userId, actorCode: 'ACT-12' } as any, natural)).rejects.toThrow(/Only the student/);
    await expect(choices.choose(a.session, randomUUID())).rejects.toThrow(/one of the streams/);
    expect(await choices.read(failed.session)).toEqual({ choice: null });
    await expect(choices.choose(failed.session, natural)).rejects.toThrow(/no stream to choose/);
  });

  it('never saves a stream the student left at the same moment', async () => {
    const s = await student();
    await choices.choose(s.session, natural);
    const [changed, promoted] = await Promise.allSettled([
      choices.choose(s.session, social),
      bulk.run({ action: 'promote', decisionIds: [s.decisionId], targetAcademicYearId: to }, registrar),
    ]);
    expect(promoted.status).toBe('fulfilled');
    const final = await prisma.streamPreference.findFirstOrThrow({ where: { studentId: s.studentId } });
    const enrollment = await placed(s.studentId);
    if (enrollment) expect(enrollment.streamId).toBe(final.firstChoiceStreamId);
    if (changed.status === 'fulfilled') expect(final.firstChoiceStreamId).toBe(social);
  });

  it('reminds once a day, and only who can sign in and has not chosen', async () => {
    const [waiting, done, offline] = await Promise.all([student(), student(), student(false)]);
    await choices.choose(done.session, natural);
    const ids = [waiting, done, offline].map((x) => x.decisionId);
    expect(await choices.remind(ids, registrar)).toEqual({ reminded: 1, alreadyReminded: 0 });
    expect(await choices.remind(ids, registrar)).toEqual({ reminded: 0, alreadyReminded: 1 });
    expect(await prisma.notification.count({ where: { recipientUserId: waiting.session.userId } })).toBe(1);
  });
});
