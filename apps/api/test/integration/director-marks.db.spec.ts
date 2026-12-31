/**
 * Real-PostgreSQL test of the marks a head may not approve themselves (IC-05): the Director decides those steps, and
 * only those. Opt-in like bulk-progression.db.spec.ts. It works in a grade, year and departments of its own.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LeadershipOpsService } from '../../src/academic-ops/leadership-ops.service.js';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { ConsolidatedResultsService } from '../../src/examinations/consolidated-results.service.js';
import { DirectorMarksService } from '../../src/examinations/director-marks.service.js';
import { directorReviewStages } from '../../src/examinations/director-review.js';
import { MarkVerificationService } from '../../src/examinations/mark-verification.service.js';
import { MarksWorkflowNotifierService } from '../../src/examinations/marks-workflow-notifier.service.js';
import { YearResultsService } from '../../src/examinations/year-results.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('marks only the Director may approve (isolated test DB)', () => {
  let prisma: PrismaService;
  let marks: DirectorMarksService;
  let review: MarkVerificationService;
  let ops: LeadershipOpsService;
  let consolidated: ConsolidatedResultsService;
  let notifier: MarksWorkflowNotifierService;
  let director: string;
  const tag = randomUUID().slice(0, 6);
  const day = (n: number) => new Date(Date.now() + n * 86_400_000);
  let gradeId: string, yearId: string, examId: string, sectionId: string;
  const enrollments: string[] = [];
  const appointments: string[] = [];
  type Staff = { userId: string; personId: string; employeeId: string };
  let mathHead: Staff, englishHead: Staff, gradeHead: Staff, teacher: Staff;
  const dept: Record<string, string> = {};
  const subject: Record<string, string> = {};
  const component: Record<string, string> = {};

  const staff = async (name: string): Promise<Staff> => {
    const p = await prisma.person.create({ data: { firstName: name, middleName: 'T', lastName: `Marks${tag}`, gender: 'Female', primaryPhone: '0900000000' } });
    const u = await prisma.userAccount.create({ data: { personId: p.id, username: `m${randomUUID().slice(0, 12)}`, passwordHash: 'x', status: 'Active' } });
    const e = await prisma.employee.create({ data: { personId: p.id, employeeCode: `M-${randomUUID().slice(0, 12)}`, jobTitle: 'Teacher', hireDate: day(-100) } });
    return { userId: u.id, personId: p.id, employeeId: e.id };
  };
  const appoint = async (who: Staff, appointmentType: 'DepartmentHead' | 'HeadOfGrade', scope: { departmentId?: string; gradeId?: string }) => {
    const a = await prisma.appointment.create({ data: { employeeId: who.employeeId, appointmentType, status: 'Active', startDate: day(-10), endDate: day(100), ...scope } });
    appointments.push(a.id);
    return a.id;
  };
  /** A new version of a course's sheet, with a line for every student unless told otherwise. */
  const submit = async (course: string, by: Staff, students = enrollments) => {
    const s = await prisma.markSubmission.create({
      data: {
        examinationId: examId, sectionId, subjectId: subject[course]!, submittedByUserId: by.userId, status: 'Submitted', submittedAt: new Date(),
        markSubmissionLines: { create: students.map((studentEnrollmentId) => ({ studentEnrollmentId, totalWeightedScore: 80, componentBreakdown: { [component[course]!]: { name: 'Test', rawScore: 80, maxScore: 100 } } })) },
      },
    });
    return s.id;
  };
  const status = async (id: string) => (await prisma.markSubmission.findUniqueOrThrow({ where: { id } })).status;
  const listed = async () => new Map([...(await directorReviewStages(prisma))].filter(([id]) => mine.includes(id)));
  const mine: string[] = [];
  const sheet = async (course: string, by: Staff, students?: string[]) => {
    const id = await submit(course, by, students);
    mine.push(id);
    return id;
  };

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    notifier = new MarksWorkflowNotifierService(prisma);
    review = new MarkVerificationService(prisma, audit, null as any);
    consolidated = new ConsolidatedResultsService(prisma);
    marks = new DirectorMarksService(prisma, review, consolidated);
    ops = Object.assign(Object.create(LeadershipOpsService.prototype), { prisma, audit, markVerification: review, consolidated });
    director = (await prisma.userRole.findFirstOrThrow({ where: { revokedAt: null, role: { code: 'ACT-03' } } })).userId;

    // A Grade 9 row of its own, so no other head of the shared test database covers it.
    gradeId = (await prisma.grade.create({ data: { gradeNumber: 9, name: `Marks ${tag}`, isActive: false } })).id;
    yearId = (await prisma.academicYear.create({ data: { code: `M${tag}`, name: `Marks ${tag}`, startDate: day(-30), endDate: day(300), status: 'Planned' } })).id;
    const term = await prisma.term.create({ data: { academicYearId: yearId, name: 'Semester 1', sequenceNo: 1, startDate: day(-30), endDate: day(100) } });
    sectionId = (await prisma.section.create({ data: { academicYearId: yearId, gradeId, name: 'A' } })).id;
    await prisma.academicResultRegister.create({ data: { academicYearId: yearId, gradeId } as any });
    examId = (await prisma.examination.create({ data: { academicYearId: yearId, termId: term.id, gradeId, name: `Final ${tag}`, examWindowStart: day(-5), examWindowEnd: day(5), status: 'Active' } })).id;
    for (const c of ['Math', 'English', 'History']) {
      dept[c] = (await prisma.department.create({ data: { code: `${c.slice(0, 2)}${tag}`, name: `${c} ${tag}` } })).id;
      subject[c] = (await prisma.subject.create({ data: { departmentId: dept[c]!, code: `${c.slice(0, 3)}${tag}`, name: `${c} ${tag}` } })).id;
      component[c] = (await prisma.assessmentComponent.create({ data: { examinationId: examId, subjectId: subject[c]!, name: 'Test', maxScore: 100, weightPercent: 100 } })).id;
    }
    for (let i = 0; i < 2; i++) {
      const p = await prisma.person.create({ data: { firstName: `Pupil${i}`, middleName: 'T', lastName: tag, gender: 'Female', primaryPhone: '0900000000' } });
      const s = await prisma.student.create({ data: { personId: p.id, studentCode: `MK/${randomUUID().slice(0, 10)}`, enrolledByUserId: director, currentLifecycleStatus: 'Active' } });
      const e = await prisma.studentEnrollment.create({ data: { studentId: s.id, academicYearId: yearId, gradeId, sectionId, status: 'Active', admissionSemester: 1, enrolledAt: day(-20) } });
      await prisma.studentCourseRegistration.createMany({ data: Object.values(subject).map((subjectId) => ({ studentId: s.id, studentEnrollmentId: e.id, academicYearId: yearId, gradeId, sectionId, subjectId, semester: 'Semester 1' })) });
      enrollments.push(e.id);
    }
    [mathHead, englishHead, gradeHead, teacher] = [await staff('MathHead'), await staff('EnglishHead'), await staff('GradeHead'), await staff('Teacher')];
    await appoint(mathHead, 'DepartmentHead', { departmentId: dept.Math });
    await appoint(englishHead, 'DepartmentHead', { departmentId: dept.English });
    await appoint(gradeHead, 'HeadOfGrade', { gradeId });
  }, 60_000);
  afterAll(async () => {
    // The appointments would otherwise stay active in the shared test database.
    if (prisma) await prisma.appointment.updateMany({ where: { id: { in: appointments } }, data: { status: 'Ended' } });
    await prisma?.$disconnect();
  });

  it('follows a section with a head’s own marks from submission to the Registrar', async () => {
    const math = await sheet('Math', mathHead);
    const english = await sheet('English', gradeHead);
    const history = await sheet('History', teacher);
    const historyHead = await staff('HistoryHead');
    await appoint(historyHead, 'DepartmentHead', { departmentId: dept.History });

    // Only the department head's own sheet is the Director's; the other two have a head who may decide.
    expect(await listed()).toEqual(new Map([[math, 'DepartmentHead']]));
    await expect(review.reviewDepartmentSubjectMarks({ markSubmissionId: math, decision: 'Approved' }, mathHead.userId)).rejects.toThrow(/The Director approves them/);
    await expect(marks.review({ markSubmissionId: history, decision: 'Approved' }, director)).rejects.toThrow(/not waiting for the Director/);
    const page = (await marks.list()).sheets.find((s) => s.id === math)!;
    expect(page).toMatchObject({ insteadOf: 'DepartmentHead', submittedByName: `MathHead Marks${tag}` });
    expect(page.lines).toHaveLength(2);
    expect((await marks.count()).total).toBeGreaterThanOrEqual(1);

    // The notice of the new sheet goes to the Director, not to the head who entered it.
    await notifier.notifyStep(math, 'Submitted');
    const noticed = await prisma.notification.findMany({ where: { recipientUserId: { in: [director, mathHead.userId] }, body: { contains: tag } } });
    expect(noticed.map((n) => n.recipientUserId)).toEqual([director]);

    // A return needs a reason and goes straight back to the teacher.
    await expect(marks.review({ markSubmissionId: math, decision: 'Returned', comments: ' ' }, director)).rejects.toThrow(/what the teacher must correct/);
    expect(await marks.review({ markSubmissionId: math, decision: 'Returned', comments: 'Check the test marks' }, director)).toEqual({ id: math, status: 'ReturnedToTeacher' });
    const math2 = await sheet('Math', mathHead);
    expect([...(await listed()).keys()]).toEqual([math2]);

    // Two decisions at the same moment: exactly one counts.
    const both = await Promise.allSettled([1, 2].map(() => marks.review({ markSubmissionId: math2, decision: 'Approved' }, director)));
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await status(math2)).toBe('SubjectApproved');

    await review.reviewDepartmentSubjectMarks({ markSubmissionId: english, decision: 'Approved' }, englishHead.userId);
    await review.reviewDepartmentSubjectMarks({ markSubmissionId: history, decision: 'Approved' }, historyHead.userId);
    // Now the Head of Grade's own sheet is the Director's, and the department head's sheet is a normal one again.
    expect(await listed()).toEqual(new Map([[english, 'HeadOfGrade']]));
    const table = await new YearResultsService(prisma).build(yearId, gradeId, true);
    const block = table.semesters!.semester1;
    expect(block).toMatchObject({ readyToForward: true, withDirectorCount: 1 });

    const session = { userId: gradeHead.userId, personId: gradeHead.personId, actorCode: 'ACT-10' } as any;
    const sent = await ops.forwardGradeSectionResults(session, { examinationId: examId, sectionId, gradeId });
    expect(sent.forwarded).toBe(2);
    expect(sent.leftForDirector).toEqual([`English ${tag}`]);
    await expect(ops.forwardGradeSectionResults(session, { examinationId: examId, sectionId, gradeId })).rejects.toThrow(/the Director must approve them/);
    let ready = (await consolidated.build(examId, { sectionId })).sectionReadiness[0]!;
    expect(ready).toMatchObject({ readyToForward: false, readyToPublish: false, sheetsWithDirector: 1, sheetsAwaitingHeadOfGrade: 0 });

    expect((await marks.review({ markSubmissionId: english, decision: 'Approved' }, director)).status).toBe('GradeApproved');
    ready = (await consolidated.build(examId, { sectionId })).sectionReadiness[0]!;
    expect(ready).toMatchObject({ readyToPublish: true, sheetsWithDirector: 0 });
    const history2 = await prisma.markApproval.findMany({ where: { markSubmissionId: { in: [math2, english] }, approverUserId: director } });
    expect(history2.map((a) => a.approvalStage).sort()).toEqual(['DirectorForDepartment', 'DirectorForGrade']);
  }, 60_000);

  it('decides both steps when one person holds both posts, and refuses a sheet with a student missing', async () => {
    await prisma.appointment.updateMany({ where: { employeeId: gradeHead.employeeId }, data: { status: 'Ended' } });
    await appoint(mathHead, 'HeadOfGrade', { gradeId });

    const clear = () => prisma.markSubmission.deleteMany({ where: { examinationId: examId } });
    await clear();
    const own = await sheet('Math', mathHead);
    expect((await listed()).get(own)).toBe('DepartmentHead');
    await marks.review({ markSubmissionId: own, decision: 'Approved' }, director);
    expect((await listed()).get(own)).toBe('HeadOfGrade');
    expect((await marks.review({ markSubmissionId: own, decision: 'Approved' }, director)).status).toBe('GradeApproved');

    await clear();
    const others = await sheet('Math', teacher, enrollments.slice(0, 1));
    expect((await listed()).has(others)).toBe(false);
    await review.reviewDepartmentSubjectMarks({ markSubmissionId: others, decision: 'Approved' }, mathHead.userId);
    expect((await listed()).get(others)).toBe('HeadOfGrade');
    await expect(marks.review({ markSubmissionId: others, decision: 'Approved' }, director)).rejects.toThrow(/missing marks/);
    expect((await marks.review({ markSubmissionId: others, decision: 'Returned', comments: 'One student is missing' }, director)).status).toBe('ReturnedToTeacher');

    // Another head who may decide takes the sheet back from the Director.
    const again = await sheet('Math', teacher);
    await review.reviewDepartmentSubjectMarks({ markSubmissionId: again, decision: 'Approved' }, mathHead.userId);
    expect((await listed()).has(again)).toBe(true);
    await appoint(englishHead, 'HeadOfGrade', { gradeId });
    expect((await listed()).has(again)).toBe(false);
  }, 60_000);
});
