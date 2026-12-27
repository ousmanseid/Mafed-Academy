/**
 * The events behind the student notices, on real PostgreSQL: saved once with the step, and never without it.
 * Opt-in and isolated like bulk-progression.db.spec.ts (MAFED_TEST_DATABASE_URL on localhost only).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { PrismaService } from '../../src/database/prisma.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { OutboxService } from '../../src/events/outbox.service.js';
import { STUDENT_NEWS_EVENT } from '../../src/events/student-news-event.js';
import { AcademicProgressionService } from '../../src/examinations/academic-progression.service.js';
import { BulkProgressionService } from '../../src/examinations/bulk-progression.service.js';
import { MarksAuditAdjustmentService } from '../../src/examinations/marks-audit-adjustment.service.js';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';
import { SectionPlacementService } from '../../src/students/section-placement.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('student news events (isolated test DB)', () => {
  let prisma: PrismaService;
  let audit: AuditLogService;
  let progression: AcademicProgressionService;
  let bulk: BulkProgressionService;
  let caller: { userId: string; actorCode: string };
  const tag = randomUUID().slice(0, 6);
  const grades: Record<number, string> = {};
  const years: Record<string, { id: string; name: string }> = {};
  let subject: string;
  let nextA: string;
  let nextB: string;

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    audit = new AuditLogService(prisma);
    progression = new AcademicProgressionService(prisma, audit);
    bulk = new BulkProgressionService(prisma);
    const staff = await prisma.person.create({
      data: { firstName: 'Reg', middleName: '', lastName: tag, gender: 'Female', primaryPhone: '0900000000', userAccount: { create: { username: `r-${tag}`, email: `r-${tag}@example.test`, passwordHash: 'x', status: 'Active' } } },
      include: { userAccount: true },
    });
    caller = { userId: staff.userAccount!.id, actorCode: ActorCode.ACT_04 };
    for (const n of [9, 10]) {
      grades[n] = ((await prisma.grade.findFirst({ where: { gradeNumber: n } })) ?? (await prisma.grade.create({ data: { gradeNumber: n, name: `Grade ${n}` } as any }))).id;
    }
    for (const [key, y] of [['past', 2020], ['from', 2050], ['to', 2051]] as const) {
      years[key] = await prisma.academicYear.create({
        data: { code: `${tag}${y}`, name: `${y}/${y + 1}`, startDate: new Date(`${y}-09-01`), endDate: new Date(`${y + 1}-07-01`), status: 'Planned' },
      });
    }
    const department = (await prisma.department.findFirst()) ?? (await prisma.department.create({ data: { code: `D${tag}`, name: `Dept ${tag}` } as any }));
    subject = (await prisma.subject.create({ data: { code: `M${tag}`, name: 'Mathematics', departmentId: department.id } as any })).id;
    for (const year of [years.past!, years.to!]) {
      for (const n of [9, 10]) await prisma.curriculum.create({ data: { academicYearId: year.id, gradeId: grades[n]!, subjectId: subject, semester: 'Both', maxMarks: 100, weeklyPeriods: 4 } as any });
    }
    const section = async (name: string) => (await prisma.section.create({ data: { academicYearId: years.to!.id, gradeId: grades[10]!, name, capacity: 40 } })).id;
    nextA = await section('A');
    nextB = await section('B');
    await prisma.section.create({ data: { academicYearId: years.to!.id, gradeId: grades[9]!, name: 'A', capacity: 40 } });
  });
  afterAll(() => prisma?.$disconnect());

  const student = async (outcome?: 'Pass' | 'Fail') => {
    const person = await prisma.person.create({ data: { firstName: 'News', middleName: '', lastName: randomUUID().slice(0, 6), gender: 'Female', primaryPhone: '0900000000' } });
    const st = await prisma.student.create({ data: { personId: person.id, studentCode: `N/${randomUUID().slice(0, 10)}`, enrolledByUserId: caller.userId } });
    if (!outcome) return { studentId: st.id, enrollmentId: '', decisionId: '' };
    const enr = await prisma.studentEnrollment.create({ data: { studentId: st.id, academicYearId: years.from!.id, gradeId: grades[9]!, status: 'Active' } });
    const d = await prisma.annualAcademicDecision.create({
      data: {
        studentEnrollmentId: enr.id, studentId: st.id, academicYearId: years.from!.id, gradeId: grades[9]!, decisionOutcome: outcome, status: outcome === 'Pass' ? 'Passed' : 'Failed',
        failedSubjectIdsJson: outcome === 'Fail' ? [{ subjectId: subject, name: 'Mathematics', annualAverage: 40 }] : [],
      },
    });
    return { studentId: st.id, enrollmentId: enr.id, decisionId: d.id };
  };
  /** Every news event of the student, whichever enrollment it belongs to. */
  const newsOf = async (studentId: string) => {
    const enrollments = await prisma.studentEnrollment.findMany({ where: { studentId }, select: { id: true } });
    return prisma.outboxEvent.findMany({ where: { eventType: STUDENT_NEWS_EVENT, aggregateId: { in: enrollments.map((e) => e.id) } }, orderBy: { createdAt: 'asc' } });
  };

  it('announces a promotion once, on both routes, and not when it is refused', async () => {
    const [single, inBulk, failed] = [await student('Pass'), await student('Pass'), await student('Fail')];
    const confirm = () => progression.confirmPromotion(single.decisionId, { targetAcademicYearId: years.to!.id, targetSectionId: nextA }, caller);
    const tries = await Promise.allSettled([confirm(), confirm()]);
    expect(tries.filter((t) => t.status === 'fulfilled')).toHaveLength(1);
    await bulk.run({ action: 'promote', decisionIds: [inBulk.decisionId, failed.decisionId], targetAcademicYearId: years.to!.id }, caller);
    for (const s of [single, inBulk]) {
      const events = await newsOf(s.studentId);
      expect(events.map((e) => e.payload)).toEqual([{ news: 'Promoted', gradeName: 'Grade 10', yearName: '2051/2052' }]);
      expect(events[0]!.aggregateId).not.toBe(s.enrollmentId); // the new enrollment
    }
    expect(await newsOf(failed.studentId)).toHaveLength(0);
  });

  it('announces repeating on both routes', async () => {
    const [single, inBulk] = [await student('Fail'), await student('Fail')];
    await progression.confirmRepeating(single.decisionId, { targetAcademicYearId: years.to!.id }, caller);
    await bulk.run({ action: 'repeat', decisionIds: [inBulk.decisionId], targetAcademicYearId: years.to!.id }, caller);
    for (const s of [single, inBulk]) expect((await newsOf(s.studentId)).map((e) => e.payload)).toEqual([{ news: 'Repeating', gradeName: 'Grade 9', yearName: '2051/2052' }]);
  });

  it('announces a supplementary exam with its subjects and date', async () => {
    const s = await student('Fail');
    const { records } = await progression.authorizeSupplementaryExam(s.decisionId, { subjectIds: [subject], examDate: '2051-07-20' }, caller);
    expect((await newsOf(s.studentId)).map((e) => e.payload)).toEqual([{ news: 'SupplementaryExam', recordId: records[0]!.id, subjects: ['Mathematics'], examDate: '2051-07-20' }]);
    await expect(progression.authorizeSupplementaryExam(s.decisionId, { subjectIds: [subject] }, caller)).rejects.toThrow();
    expect(await newsOf(s.studentId)).toHaveLength(1);
  });

  it('announces next-year registration and a new section, but not a year that is over or the same section again', async () => {
    const flow = new EnrollmentWorkflowService(prisma, audit, {} as any, {} as any);
    const s = await student();
    const past = await student();
    await flow.enrollStudentAdditionalYear(s.studentId, { academicYearId: years.to!.id, gradeId: grades[9]!, gradeLevel: 'Grade 9' }, caller as any);
    await flow.enrollStudentAdditionalYear(past.studentId, { academicYearId: years.past!.id, gradeId: grades[9]!, gradeLevel: 'Grade 9' }, caller as any);
    expect((await newsOf(s.studentId)).map((e) => e.payload)).toEqual([{ news: 'Registered', gradeName: 'Grade 9', yearName: '2051/2052' }]);
    expect(await newsOf(past.studentId)).toHaveLength(0);

    const p = await student('Pass');
    await progression.confirmPromotion(p.decisionId, { targetAcademicYearId: years.to!.id, targetSectionId: nextA }, caller);
    const placement = new SectionPlacementService(prisma, audit);
    const place = () => placement.assignSection({ studentId: p.studentId, academicYearId: years.to!.id, sectionId: nextB, assignedByUserId: caller.userId });
    await place();
    await place();
    expect((await newsOf(p.studentId)).map((e) => (e.payload as any).news)).toEqual(['Promoted', 'SectionAssigned']);
  });

  it('tells only the student whose result was corrected', async () => {
    const [target, classmate] = [await student('Pass'), await student('Pass')];
    const term = await prisma.term.create({ data: { academicYearId: years.from!.id, name: 'Semester 1', sequenceNo: 1, startDate: new Date('2050-09-01'), endDate: new Date('2051-02-01') } });
    const exam = await prisma.examination.create({
      data: { academicYearId: years.from!.id, termId: term.id, gradeId: grades[9]!, name: 'Final Exam', examWindowStart: new Date('2051-01-10'), examWindowEnd: new Date('2051-01-20'), status: 'Closed' },
    });
    const pub = await prisma.resultPublication.create({ data: { examinationId: exam.id, gradeId: grades[9]!, publishedByUserId: caller.userId } });
    await prisma.publishedResult.createMany({ data: [target, classmate].map((s) => ({ resultPublicationId: pub.id, studentEnrollmentId: s.enrollmentId, subjectId: subject, finalScore: 60 })) });
    const request = await prisma.correctionRequest.create({
      data: { resultPublicationId: pub.id, studentEnrollmentId: target.enrollmentId, subjectId: subject, requestedByUserId: caller.userId, reason: 'Added wrongly', proposedScore: 70, status: 'Approved' },
    });
    const service = new (MarksAuditAdjustmentService as any)(prisma, audit, new OutboxService(prisma), { evaluateScore: vi.fn() });
    await service.publishCorrectionRevision(request.id, caller.userId);
    expect((await newsOf(target.studentId)).map((e) => e.payload)).toEqual([{ news: 'ResultsCorrected', correctionRequestId: request.id, examinationName: 'Final Exam' }]);
    expect(await newsOf(classmate.studentId)).toHaveLength(0);
  });
});
