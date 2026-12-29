/**
 * Real-PostgreSQL integration tests for registration ↔ course enrollment integrity.
 *
 * Opt-in and isolated: runs ONLY when MAFED_TEST_DATABASE_URL points at a localhost database
 * (e.g. a throwaway Docker container with all migrations applied). It never runs against the
 * application's configured DATABASE_URL.
 *
 *   MAFED_TEST_DATABASE_URL=postgresql://user:pw@localhost:55432/mafed_test npx vitest run test/integration
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { PrismaService } from '../../src/database/prisma.service.js';
import { EnrollmentWorkflowService } from '../../src/portals/enrollment-workflow.service.js';
import { MarkEntryService } from '../../src/examinations/mark-entry.service.js';
import { TeacherOpsService } from '../../src/academic-ops/teacher-ops.service.js';
import { AcademicRecordsService } from '../../src/portals/academic-records.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import { CurriculumService } from '../../src/academics/curriculum.service.js';
import {
  planCurriculumCourses,
  registerEnrollmentCourses,
} from '../../src/academics/course-enrollment.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('enrollment integrity on real PostgreSQL (isolated test DB)', () => {
  let prisma: PrismaService;
  let workflow: EnrollmentWorkflowService;
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const mailer = {
    sendStudentWelcomeCredentialsEmail: vi.fn().mockResolvedValue({ sent: false, error: 'test' }),
    sendReturningStudentConfirmationEmail: vi.fn().mockResolvedValue({ sent: false }),
  };
  const tag = randomUUID().slice(0, 8);
  const registrarUserId = randomUUID();

  // fixtures
  let prevYear: any, curYear: any, g9: any, g10: any, sec9A: any, sec10A: any, sec10B: any;
  let math: any, physics: any, art: any, retired: any, dept: any;

  async function makePerson(first: string) {
    return prisma.person.create({
      data: { firstName: first, middleName: '', lastName: tag, gender: 'Female', primaryPhone: '0900000000' },
    });
  }

  async function makeStudent(name: string) {
    const person = await makePerson(name);
    return prisma.student.create({
      data: { personId: person.id, studentCode: `T/${tag}/${name}`, enrolledByUserId: registrarUserId },
    });
  }

  const makeFile = (name: string) =>
    prisma.documentFile.create({
      data: { storageKey: `${name}-${randomUUID()}`, originalFilename: `${name}.pdf`, mimeType: 'application/pdf', byteSize: 10, sha256Hex: 'a'.repeat(64), uploadedByUserId: registrarUserId },
    });

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    workflow = new EnrollmentWorkflowService(prisma, audit as any, {} as any, mailer as any);

    dept = await prisma.department.create({ data: { code: `D${tag}`, name: 'Sciences' } });
    const subj = (code: string, isActive = true) =>
      prisma.subject.create({ data: { departmentId: dept.id, code: `${code}${tag}`, name: code, isActive } });
    [math, physics, art, retired] = await Promise.all([subj('MATH'), subj('PHYS'), subj('ART'), subj('OLD', false)]);

    const year = (code: string, start: string, end: string, isCurrent: boolean) =>
      prisma.academicYear.create({
        data: { code: `${code}-${tag}`, name: code, startDate: new Date(start), endDate: new Date(end), isCurrent },
      });
    prevYear = await year('2025-2026', '2025-09-01', '2026-07-01', false);
    curYear = await year('2026-2027', '2026-09-01', '2027-07-01', false);

    g9 = await prisma.grade.create({ data: { gradeNumber: 9, name: `Grade 9 ${tag}` } });
    g10 = await prisma.grade.create({ data: { gradeNumber: 10, name: `Grade 10 ${tag}` } });
    sec9A = await prisma.section.create({ data: { academicYearId: prevYear.id, gradeId: g9.id, name: '9A', capacity: 40 } });
    sec10A = await prisma.section.create({ data: { academicYearId: curYear.id, gradeId: g10.id, name: '10A', capacity: 40 } });
    sec10B = await prisma.section.create({ data: { academicYearId: curYear.id, gradeId: g10.id, name: '10B', capacity: 40 } });

    await prisma.curriculum.createMany({
      data: [
        { academicYearId: prevYear.id, gradeId: g9.id, subjectId: math.id, semester: 'Both', weeklyPeriods: 5 },
        { academicYearId: curYear.id, gradeId: g10.id, subjectId: math.id, semester: 'Both', weeklyPeriods: 6 },
        { academicYearId: curYear.id, gradeId: g10.id, subjectId: physics.id, semester: 'Semester 1', weeklyPeriods: 4 },
        { academicYearId: curYear.id, gradeId: g10.id, subjectId: retired.id, semester: 'Both', weeklyPeriods: 1 },
        // section-specific offering for 10B only
        { academicYearId: curYear.id, gradeId: g10.id, subjectId: art.id, sectionId: sec10B.id, semester: 'Semester 2', weeklyPeriods: 2 },
      ],
    });
  }, 60_000);

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('saves one SMS-only receipt event when Finance verifies an admission payment, and none for a rejection', async () => {
    const person = await makePerson('Payer');
    const campaign = await prisma.admissionCampaign.create({
      data: { academicYearId: curYear.id, name: `C ${tag}`, opensAt: new Date('2026-01-01'), closesAt: new Date('2027-01-01') } as any,
    });
    const make = (n: number) =>
      prisma.application.create({
        data: {
          applicationNumber: `A${n}-${tag}`, campaignId: campaign.id, applicantPersonId: person.id, submittedByUserId: registrarUserId,
          pathway: 'New', targetGradeId: g10.id, studentName: 'Payer Test', status: 'ApprovedByAdmissions',
          paymentInfoJson: { method: 'telebirr', reference: `REF${n}-${tag}`, requiredAmountEtb: 300, amountEtb: 300 },
        },
      });
    const [paid, refused] = [await make(1), await make(2)];
    const caller = { userId: registrarUserId, actorCode: ActorCode.ACT_07 };
    const done = await workflow.verifyAdmissionPayment({ applicationId: paid.id }, caller);
    await workflow.verifyAdmissionPayment({ applicationId: refused.id, action: 'REJECT', rejectionReason: 'Reference not found' }, caller);
    const payments = await prisma.payment.findMany({ where: { applicationId: { in: [paid.id, refused.id] } } });
    const events = await prisma.outboxEvent.findMany({ where: { aggregateId: { in: payments.map((p) => p.id) } } });
    expect(payments).toHaveLength(2);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      aggregateId: done.payment.id, eventType: 'payment.allocated_and_receipted', status: 'Pending',
      payload: { smsOnly: true, amountEtb: 300, receiptNumber: (done as any).receipt.receiptNumber },
    });
  });

  it('saves an SMS event with every admission step, and tells applicant and guardian about corrections and the waiting list', async () => {
    const statusEmail = vi.fn().mockResolvedValue({ sent: true });
    const guardianNotice = vi.fn().mockResolvedValue({ sent: true });
    const flow = new EnrollmentWorkflowService(
      prisma, audit as any, {} as any,
      { ...mailer, sendStatusUpdateEmail: statusEmail, sendGuardianNotice: guardianNotice, sendApplicationConfirmation: vi.fn().mockResolvedValue({ sent: true }) } as any,
    );
    const person = await makePerson('Applicant');
    const gp = await prisma.person.create({
      data: {
        firstName: 'Guard', middleName: '', lastName: tag, gender: 'Female', primaryPhone: '+251911223344',
        userAccount: { create: { username: `g-${tag}`, email: `g-${tag}@example.test`, passwordHash: 'x', status: 'Active' } },
      },
      include: { userAccount: true },
    });
    const guardian = await prisma.guardian.create({ data: { personId: gp.id } });
    const campaign = await prisma.admissionCampaign.create({
      data: { academicYearId: curYear.id, name: `S ${tag}`, opensAt: new Date('2026-01-01'), closesAt: new Date('2027-01-01'), applicationFeeRequired: false },
    });
    const email = `a-${tag}@example.test`;
    const app = await prisma.application.create({
      data: {
        applicationNumber: `S1-${tag}`.toUpperCase(), campaignId: campaign.id, applicantPersonId: person.id, submittedByUserId: registrarUserId,
        pathway: 'Transfer', targetGradeId: g10.id, gradeLevel: 'Grade 10', studentName: 'Step Test', status: 'Draft', previousSchool: 'Old School',
        applicantEmail: email, applicantPhone: '+251922334455', guardianId: guardian.id,
        transferRecords: { create: { previousSchoolName: 'Old School', lastGradeCompleted: 9, transcriptFileId: (await makeFile('T')).id } },
      },
    });
    const officer = { userId: registrarUserId, actorCode: ActorCode.ACT_05 };
    const act = (body: any, who: any = officer) => flow.updateApplicationWorkflow(app.id, body, who);
    const news = async () =>
      (await prisma.outboxEvent.findMany({ where: { aggregateId: app.id }, orderBy: { createdAt: 'asc' } })).map((e) => e.payload as any);

    await flow.finalizeApplicationSubmission(app.applicationNumber, { email });
    await flow.finalizeApplicationSubmission(app.applicationNumber, { email }); // pressed twice
    expect((await news()).map((n) => n.admissionNews)).toEqual(['Submitted']);

    // A rejected transfer clearance used to be silent.
    await act({ action: 'VERIFY_TRANSFER_CLEARANCE', approved: false, reason: 'The stamp is missing' });
    await vi.waitFor(() => expect(guardianNotice).toHaveBeenCalledTimes(1));
    expect(statusEmail).toHaveBeenLastCalledWith(expect.objectContaining({ toEmail: email, status: 'Correction Requested', notes: expect.stringContaining('stamp') }));
    await act({ action: 'REQUEST_CORRECTION', correctionNotes: 'Please upload it again' });
    await act({ action: 'RESUBMIT', verificationEmail: email }, {});
    await act({ action: 'REQUEST_CORRECTION', correctionNotes: 'Still not readable' });
    await act({ action: 'RESUBMIT', verificationEmail: email }, {});
    await act({ action: 'WAITLIST' });
    await act({ action: 'REJECT', reason: 'No seats are left' });

    const all = await news();
    expect(all.map((n) => n.admissionNews)).toEqual(['Submitted', 'NeedsCorrection', 'NeedsCorrection', 'NeedsCorrection', 'WaitingList', 'Rejected']);
    expect(all.every((n) => n.smsOnly === true && n.applicationId === app.id)).toBe(true);
    // The same news of one submission shares a round; a resubmission starts a new one.
    expect(all[1].round).toBe(all[2].round);
    expect(all[3].round).not.toBe(all[2].round);
    await vi.waitFor(async () =>
      expect((await prisma.notification.findMany({ where: { recipientUserId: gp.userAccount!.id } })).map((n) => n.title.replace(/^Application \S+ /, '')).sort()).toEqual(
        ['needs a correction', 'needs a correction', 'needs a correction', 'on the waiting list', 'rejected'],
      ),
    );
  });

  it('saves an approval event only when the approval itself is saved', async () => {
    const person = await makePerson('Approved');
    const campaign = await prisma.admissionCampaign.create({
      data: { academicYearId: curYear.id, name: `P ${tag}`, opensAt: new Date('2026-01-01'), closesAt: new Date('2027-01-01') },
    });
    const file = await makeFile('I');
    const app = await prisma.application.create({
      data: {
        applicationNumber: `P1-${tag}`, campaignId: campaign.id, applicantPersonId: person.id, submittedByUserId: registrarUserId, pathway: 'New',
        targetGradeId: g10.id, gradeLevel: 'Grade 10', studentName: 'Approve Test', status: 'UnderReview', applicantEmail: `p-${tag}@example.test`,
        applicationDocuments: { create: { docRequirementCode: 'ID', documentFileId: file.id, verificationStatus: 'Pending' } },
      },
    });
    const flow = new EnrollmentWorkflowService(prisma, audit as any, {} as any, { sendStatusUpdateEmail: vi.fn().mockResolvedValue({}) } as any);
    const approve = () => flow.updateApplicationWorkflow(app.id, { action: 'APPROVE' }, { userId: registrarUserId, actorCode: ActorCode.ACT_05 });
    const events = () => prisma.outboxEvent.findMany({ where: { aggregateId: app.id } });
    await expect(approve()).rejects.toThrow(/verified/);
    expect(await events()).toHaveLength(0);
    await prisma.applicationDocument.updateMany({ where: { applicationId: app.id }, data: { verificationStatus: 'Verified' } });
    const results = await Promise.allSettled([approve(), approve()]); // two officers at once
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await events()).map((e) => (e.payload as any).admissionNews)).toEqual(['Approved']);
  });

  it('plans curriculum courses from the real schema (semester, section, active subject rules)', async () => {
    const plan = await planCurriculumCourses(prisma, {
      academicYearId: curYear.id,
      gradeId: g10.id,
      requiresStream: false,
      sectionId: sec10A.id,
    });
    const keys = plan.map((p) => `${p.subjectId === math.id ? 'MATH' : p.subjectId === physics.id ? 'PHYS' : 'OTHER'}:${p.semester}`).sort();
    expect(keys).toEqual(['MATH:Semester 1', 'MATH:Semester 2', 'PHYS:Semester 1']);

    const planB = await planCurriculumCourses(prisma, {
      academicYearId: curYear.id,
      gradeId: g10.id,
      requiresStream: false,
      sectionId: sec10B.id,
    });
    expect(planB.some((p) => p.subjectId === art.id && p.semester === 'Semester 2')).toBe(true);
  });

  it('prevents duplicate course enrollment under concurrent registration requests', async () => {
    const student = await makeStudent('Concurrent');
    const enrollment = await prisma.studentEnrollment.create({
      data: { studentId: student.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10A.id, status: 'Active' },
    });
    const courses = await planCurriculumCourses(prisma, {
      academicYearId: curYear.id, gradeId: g10.id, requiresStream: false, sectionId: sec10A.id,
    });

    await Promise.all(
      Array.from({ length: 6 }, () =>
        prisma.$transaction((tx) =>
          registerEnrollmentCourses(tx, {
            studentId: student.id,
            studentEnrollmentId: enrollment.id,
            academicYearId: curYear.id,
            gradeId: g10.id,
            sectionId: sec10A.id,
            courses,
          }),
        ),
      ),
    );

    const rows = await prisma.studentCourseRegistration.findMany({ where: { studentEnrollmentId: enrollment.id } });
    expect(rows).toHaveLength(courses.length);
    expect(new Set(rows.map((r) => `${r.subjectId}:${r.semester}`)).size).toBe(rows.length);
  });

  it('enforces one enrollment per student per academic year at the database level (IC-02)', async () => {
    const student = await makeStudent('DupYear');
    const attempt = () =>
      prisma.studentEnrollment.create({
        data: { studentId: student.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10A.id, status: 'Active' },
      });
    const results = await Promise.allSettled([attempt(), attempt(), attempt()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('rolls back the enrollment when a required course operation fails inside the transaction', async () => {
    const student = await makeStudent('Rollback');
    await expect(
      prisma.$transaction(async (tx) => {
        const enr = await tx.studentEnrollment.create({
          data: { studentId: student.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10A.id, status: 'Active' },
        });
        await registerEnrollmentCourses(tx, {
          studentId: student.id,
          studentEnrollmentId: enr.id,
          academicYearId: curYear.id,
          gradeId: g10.id,
          courses: [{ subjectId: randomUUID(), semester: 'Semester 1', maxMarks: 100 }], // FK violation
        });
      }),
    ).rejects.toThrow();
    expect(await prisma.studentEnrollment.count({ where: { studentId: student.id } })).toBe(0);
  });

  it('registers a returning student for the new year with new courses while preserving all history', async () => {
    const student = await makeStudent('Returning');
    const oldEnr = await prisma.studentEnrollment.create({
      data: { studentId: student.id, academicYearId: prevYear.id, gradeId: g9.id, sectionId: sec9A.id, status: 'Active' },
    });
    await prisma.studentCourseRegistration.createMany({
      data: ['Semester 1', 'Semester 2'].map((semester) => ({
        studentId: student.id, studentEnrollmentId: oldEnr.id, academicYearId: prevYear.id,
        gradeId: g9.id, sectionId: sec9A.id, subjectId: math.id, semester,
      })),
    });
    const record = await prisma.studentAcademicRecord.create({
      data: {
        studentId: student.id, academicYearId: prevYear.id, academicYear: prevYear.code, gradeId: g9.id,
        grade: g9.name, semester: 'Semester 1', subjectsJson: [{ subjectName: 'MATH', score: 91 }],
        averageMarks: 91, sourceType: 'MAFED',
      },
    });

    const result = await workflow.enrollStudentAdditionalYear(
      student.studentCode,
      {
        academicYearId: curYear.id, gradeId: g10.id, gradeLevel: 'Grade 10', sectionId: sec10A.id,
        historicalRecords: [
          // Attempted overwrite of an existing prior-year record must be ignored.
          { academicYear: prevYear.code, gradeLevel: g9.name, termName: 'Semester 1', subjects: [{ subjectName: 'MATH', score: 10 }] },
        ],
      },
      { userId: registrarUserId, actorCode: ActorCode.ACT_04 },
    );
    expect(result.success).toBe(true);
    expect(result.studentCode).toBe(student.studentCode); // permanent ID preserved

    const enrollments = await prisma.studentEnrollment.findMany({ where: { studentId: student.id } });
    expect(enrollments).toHaveLength(2);
    const prev = enrollments.find((e) => e.academicYearId === prevYear.id)!;
    const cur = enrollments.find((e) => e.academicYearId === curYear.id)!;
    expect(prev.status).toBe('Completed'); // closed, not deleted
    expect(prev.gradeId).toBe(g9.id);
    expect(cur.status).toBe('Active');

    const prevCourses = await prisma.studentCourseRegistration.findMany({ where: { studentEnrollmentId: prev.id } });
    expect(prevCourses).toHaveLength(2); // history untouched
    const curCourses = await prisma.studentCourseRegistration.findMany({ where: { studentEnrollmentId: cur.id } });
    expect(curCourses.map((c) => `${c.subjectId}:${c.semester}`).sort()).toEqual(
      [`${math.id}:Semester 1`, `${math.id}:Semester 2`, `${physics.id}:Semester 1`].sort(),
    );

    const recordAfter = await prisma.studentAcademicRecord.findUnique({ where: { id: record.id } });
    expect(Number(recordAfter!.averageMarks)).toBe(91); // not overwritten

    // Re-registering the same year is rejected; no duplicates created.
    await expect(
      workflow.enrollStudentAdditionalYear(
        student.studentCode,
        { academicYearId: curYear.id, gradeId: g10.id, gradeLevel: 'Grade 10', sectionId: sec10A.id },
        { userId: registrarUserId, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/already registered/);

    // Student dashboard separates current courses from historical ones.
    const profile: any = await workflow.getMyStudentProfile(
      { actorCode: ActorCode.ACT_11, personId: student.personId, userId: randomUUID() } as any,
    );
    expect(profile.data.currentAcademicYear.academicYearId).toBe(curYear.id);
    expect(profile.data.enrolledSubjects.map((s: any) => s.subjectId).sort()).toEqual([math.id, physics.id].sort());
    const mathRow = profile.data.enrolledSubjects.find((s: any) => s.subjectId === math.id);
    expect(mathRow.semesters.sort()).toEqual(['Semester 1', 'Semester 2']);
    expect(mathRow.subjectName).toBe('MATH');
    expect(mathRow.periodsPerWeek).toBe(6);
    expect(profile.data.historicalCourses).toHaveLength(1);
    expect(profile.data.historicalCourses[0].academicYearId).toBe(prevYear.id);
    expect(profile.data.historicalCourses[0].courses.map((c: any) => c.subjectId)).toEqual([math.id]);
  });

  it('rejects registration (creating nothing) when the target grade has no curriculum', async () => {
    const student = await makeStudent('NoCurriculum');
    const g11 = await prisma.grade.create({ data: { gradeNumber: 11, name: `Grade 11 ${tag}` } });
    await expect(
      workflow.enrollStudentAdditionalYear(
        student.studentCode,
        { academicYearId: curYear.id, gradeId: g11.id, gradeLevel: 'Grade 11' },
        { userId: registrarUserId, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/No courses are configured/);
    expect(await prisma.studentEnrollment.count({ where: { studentId: student.id } })).toBe(0);
  });

  it('teachers see only students registered in their course and cannot mark anyone else', async () => {
    const teacherPerson = await makePerson('Teacher');
    const employee = await prisma.employee.create({
      data: { personId: teacherPerson.id, employeeCode: `E-${tag}`, jobTitle: 'Teacher', hireDate: new Date('2020-01-01') },
    });
    await prisma.teacherAssignment.create({
      data: { academicYearId: curYear.id, sectionId: sec10A.id, subjectId: physics.id, employeeId: employee.id },
    });
    const term = await prisma.term.create({
      data: { academicYearId: curYear.id, name: 'Term 1', sequenceNo: 1, startDate: new Date('2026-09-01'), endDate: new Date('2027-01-31') },
    });
    const exam = await prisma.examination.create({
      data: {
        academicYearId: curYear.id, termId: term.id, gradeId: g10.id, name: 'Midterm', status: 'Active',
        examWindowStart: new Date('2026-11-01'), examWindowEnd: new Date('2026-11-10'),
      },
    });
    const component = await prisma.assessmentComponent.create({
      data: { examinationId: exam.id, subjectId: physics.id, name: 'Midterm', maxScore: 50, weightPercent: 100 },
    });

    // Enrolled in 10A with Physics; another in 10A WITHOUT physics registration; another in 10B.
    const mk = async (name: string, sectionId: string, withPhysics: boolean) => {
      const st = await makeStudent(name);
      const enr = await prisma.studentEnrollment.create({
        data: { studentId: st.id, academicYearId: curYear.id, gradeId: g10.id, sectionId, status: 'Active' },
      });
      if (withPhysics) {
        await prisma.studentCourseRegistration.create({
          data: { studentId: st.id, studentEnrollmentId: enr.id, academicYearId: curYear.id, gradeId: g10.id, sectionId, subjectId: physics.id, semester: 'Semester 1' },
        });
      }
      return enr;
    };
    const enrolled = await mk('InCourse', sec10A.id, true);
    const notInCourse = await mk('NoPhysics', sec10A.id, false);
    const otherSection = await mk('OtherSection', sec10B.id, true);

    const teacherOps = new TeacherOpsService(prisma, audit as any, new MarkEntryService(prisma, audit as any, { emit: vi.fn() } as any, {} as any, {} as any) as any);
    const workbench: any = await teacherOps.getGradebookWorkbench(
      { personId: teacherPerson.id, userId: randomUUID(), actorCode: ActorCode.ACT_08 } as any,
      { sectionId: sec10A.id, subjectId: physics.id, examinationId: exam.id },
    );
    const rosterIds = workbench.roster.map((r: any) => r.studentEnrollmentId);
    expect(rosterIds).toContain(enrolled.id);
    expect(rosterIds).not.toContain(notInCourse.id); // same section, not registered in Physics
    expect(rosterIds).not.toContain(otherSection.id); // registered in Physics, different section
    const registeredInSection = await prisma.studentCourseRegistration.findMany({
      where: { subjectId: physics.id, sectionId: sec10A.id, academicYearId: curYear.id, status: 'Registered' },
      distinct: ['studentEnrollmentId'],
      select: { studentEnrollmentId: true },
    });
    expect(new Set(rosterIds)).toEqual(new Set(registeredInSection.map((r) => r.studentEnrollmentId)));

    const markEntry = new MarkEntryService(
      prisma,
      audit as any,
      { emit: vi.fn() } as any,
      { isTeacherAssigned: vi.fn().mockResolvedValue(true) } as any,
      {} as any,
    );
    // Marks can only be entered while the Registrar has the entry period open.
    await prisma.assessmentEntryWindow.createMany({
      data: ['test', 'assignment', 'final'].map((category) => ({ examinationId: exam.id, category, opensAt: new Date(Date.now() - 86_400_000), closesAt: new Date(Date.now() + 86_400_000) })),
    });
    const base = {
      examinationId: exam.id, sectionId: sec10A.id, subjectId: physics.id,
      assessmentComponentId: component.id, employeeId: employee.id,
    };
    for (const intruder of [notInCourse.id, otherSection.id]) {
      await expect(
        markEntry.saveDraftMarks({ ...base, scores: [{ studentEnrollmentId: intruder, rawScore: 40 }] }, randomUUID()),
      ).rejects.toThrow(/not registered in this course/);
    }
    const saved = await markEntry.saveDraftMarks(
      { ...base, scores: [{ studentEnrollmentId: enrolled.id, rawScore: 42 }] },
      randomUUID(),
    );
    expect(saved.count).toBe(1);
    expect(await prisma.studentMark.count({ where: { assessmentComponentId: component.id } })).toBe(1);
  });

  it('reactivating a withdrawn student enrolls the new year courses and keeps prior records', async () => {
    const student = await makeStudent('Withdrawn');
    await prisma.student.update({ where: { id: student.id }, data: { currentLifecycleStatus: 'Withdrawn' } });
    const oldEnr = await prisma.studentEnrollment.create({
      data: { studentId: student.id, academicYearId: prevYear.id, gradeId: g9.id, sectionId: sec9A.id, status: 'Withdrawn' },
    });
    const records = new AcademicRecordsService(prisma, audit as any, mailer as any);
    await records.reactivateWithdrawnStudent(
      { studentId: student.id, targetAcademicYearId: curYear.id, targetGradeId: g10.id, targetSectionId: sec10A.id },
      { userId: registrarUserId, actorCode: ActorCode.ACT_04 },
    );
    const enrollments = await prisma.studentEnrollment.findMany({ where: { studentId: student.id } });
    expect(enrollments.find((e) => e.id === oldEnr.id)?.status).toBe('Withdrawn'); // history kept
    const cur = enrollments.find((e) => e.academicYearId === curYear.id)!;
    expect(await prisma.studentCourseRegistration.count({ where: { studentEnrollmentId: cur.id } })).toBe(3);

    await expect(
      records.reactivateWithdrawnStudent(
        { studentId: student.id, targetAcademicYearId: curYear.id, targetGradeId: g10.id, targetSectionId: sec9A.id },
        { userId: registrarUserId, actorCode: ActorCode.ACT_04 },
      ),
    ).rejects.toThrow(/does not belong to the chosen academic year and grade/);
  });

  it('backfill migration registers curriculum courses for legacy active enrollments, idempotently', async () => {
    const legacy = await makeStudent('Legacy');
    const enr = await prisma.studentEnrollment.create({
      data: { studentId: legacy.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10B.id, status: 'Active' },
    });
    const completed = await makeStudent('LegacyCompleted');
    const doneEnr = await prisma.studentEnrollment.create({
      data: { studentId: completed.id, academicYearId: prevYear.id, gradeId: g9.id, sectionId: sec9A.id, status: 'Completed' },
    });

    const sql = readFileSync(
      path.resolve(import.meta.dirname, '../../prisma/migrations/20261204000022_enrollment_integrity_and_performance_indexes/migration.sql'),
      'utf8',
    );
    const insert = sql.slice(sql.indexOf('INSERT INTO "course_registration"'));
    await prisma.$executeRawUnsafe(insert);
    await prisma.$executeRawUnsafe(insert); // idempotent

    const rows = await prisma.studentCourseRegistration.findMany({ where: { studentEnrollmentId: enr.id } });
    expect(rows.map((r) => `${r.subjectId}:${r.semester}`).sort()).toEqual(
      [`${math.id}:Semester 1`, `${math.id}:Semester 2`, `${physics.id}:Semester 1`, `${art.id}:Semester 2`].sort(),
    );
    expect(await prisma.studentCourseRegistration.count({ where: { studentEnrollmentId: doneEnr.id } })).toBe(0);
  });
  it('marks follow the examination semester: Semester 2 exams accept only Semester 2 course registrations', async () => {
    const term2 = await prisma.term.create({
      data: { academicYearId: curYear.id, name: 'Semester 2', sequenceNo: 2, startDate: new Date('2027-02-01'), endDate: new Date('2027-06-30') },
    });
    const exam = await prisma.examination.create({
      data: {
        academicYearId: curYear.id, termId: term2.id, gradeId: g10.id, name: 'Final S2', status: 'Active',
        examWindowStart: new Date('2027-06-01'), examWindowEnd: new Date('2027-06-10'),
      },
    });
    const component = await prisma.assessmentComponent.create({
      data: { examinationId: exam.id, subjectId: math.id, name: 'Final', maxScore: 100, weightPercent: 100 },
    });
    const teacherPerson = await makePerson('SemTeacher');
    const teacherUser = await prisma.userAccount.create({
      data: { personId: teacherPerson.id, username: `semteacher.${tag}`, passwordHash: 'x', status: 'Active' },
    });
    const employee = await prisma.employee.create({
      data: { personId: teacherPerson.id, employeeCode: `ES-${tag}`, jobTitle: 'Teacher', hireDate: new Date('2020-01-01') },
    });

    const enrollWith = async (name: string, semesters: string[]) => {
      const st = await makeStudent(name);
      const enr = await prisma.studentEnrollment.create({
        data: { studentId: st.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10A.id, status: 'Active' },
      });
      for (const semester of semesters) {
        await prisma.studentCourseRegistration.create({
          data: { studentId: st.id, studentEnrollmentId: enr.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10A.id, subjectId: math.id, semester },
        });
      }
      return enr;
    };
    const bothSemesters = await enrollWith('MathBoth', ['Semester 1', 'Semester 2']);
    const semesterOneOnly = await enrollWith('MathS1Only', ['Semester 1']);

    const markEntry = new MarkEntryService(
      prisma,
      audit as any,
      { emit: vi.fn() } as any,
      { isTeacherAssigned: vi.fn().mockResolvedValue(true) } as any,
      { validateSubjectWeighting: vi.fn().mockResolvedValue({ isValid: true, totalWeight: 100 }) } as any,
    );
    // Marks can only be entered while the Registrar has the entry period open.
    await prisma.assessmentEntryWindow.createMany({
      data: ['test', 'assignment', 'final'].map((category) => ({ examinationId: exam.id, category, opensAt: new Date(Date.now() - 86_400_000), closesAt: new Date(Date.now() + 86_400_000) })),
    });
    const base = {
      examinationId: exam.id, sectionId: sec10A.id, subjectId: math.id,
      assessmentComponentId: component.id, employeeId: employee.id,
    };

    await expect(
      markEntry.saveDraftMarks({ ...base, scores: [{ studentEnrollmentId: semesterOneOnly.id, rawScore: 70 }] }, teacherUser.id),
    ).rejects.toThrow(/not registered in this course for Semester 2/);

    // A section from another academic year can never be used with this examination.
    await expect(
      markEntry.saveDraftMarks({ ...base, sectionId: sec9A.id, scores: [{ studentEnrollmentId: bothSemesters.id, rawScore: 70 }] }, teacherUser.id),
    ).rejects.toThrow(/does not belong to the examination academic year/);

    // Every student registered in Semester 2 Math in this section (incl. earlier fixtures) needs a mark.
    const eligible = await prisma.studentEnrollment.findMany({
      where: {
        academicYearId: curYear.id, sectionId: sec10A.id, status: { in: ['Active', 'Repeating'] },
        courseRegistrations: { some: { subjectId: math.id, semester: 'Semester 2', status: 'Registered' } },
      },
      select: { id: true },
    });
    expect(eligible.map((e) => e.id)).toContain(bothSemesters.id);
    expect(eligible.map((e) => e.id)).not.toContain(semesterOneOnly.id);
    await markEntry.saveDraftMarks(
      { ...base, scores: eligible.map((e) => ({ studentEnrollmentId: e.id, rawScore: 81 })) },
      teacherUser.id,
    );

    // Submission only builds lines for students registered in this course for Semester 2 and
    // locks their marks; Semester-1-only students never receive a zero-score line.
    const submitted = await markEntry.submitMarksForReview(
      { examinationId: exam.id, sectionId: sec10A.id, subjectId: math.id, employeeId: employee.id },
      teacherUser.id,
    );
    const lines = await prisma.markSubmissionLine.findMany({ where: { markSubmissionId: submitted.submission.id } });
    const lineEnrollments = lines.map((l) => l.studentEnrollmentId);
    expect(lineEnrollments).toContain(bothSemesters.id);
    expect(lineEnrollments).not.toContain(semesterOneOnly.id);
    expect(new Set(lineEnrollments)).toEqual(new Set(eligible.map((e) => e.id)));
    const mark = await prisma.studentMark.findFirst({ where: { assessmentComponentId: component.id, studentEnrollmentId: bothSemesters.id } });
    expect(mark?.status).toBe('LockedInSubmission');
  });

  it('curriculum coverage audit reports semester gaps, inactive subjects and enrollments without courses', async () => {
    const curriculum = new CurriculumService(prisma, audit as any);
    const report = await curriculum.getCurriculumCoverage(curYear.id);
    expect(report.academicYear.id).toBe(curYear.id);
    const g10Row = report.grades.find((g) => g.gradeId === g10.id)!;
    expect(g10Row).toMatchObject({ status: 'Complete', semester1SubjectCount: 2, sectionSpecificRows: 1 });
    expect(g10Row.semester2SubjectCount).toBe(2); // Math (Both) + Art (10B, Semester 2)
    expect(g10Row.inactiveSubjects.map((s) => s.id)).toEqual([retired.id]);
    expect(report.grades.find((g) => g.gradeId === g9.id)!.status).toBe('NotConfigured');
  });

  describe('Excel bulk import', () => {
    let importYear: any, historyYear: any, importGrade: any, bareGrade: any, records: AcademicRecordsService;
    const caller = { userId: registrarUserId, actorCode: ActorCode.ACT_04 };
    const gradeNumber = 9; // Grades 9 and 10: active, and no stream needed
    const activeGrade = async (n: number) =>
      (await prisma.grade.findFirst({ where: { gradeNumber: n, isActive: true } })) ?? prisma.grade.create({ data: { gradeNumber: n, name: `Grade ${n}` } });
    const row = (n: number, email: string, overrides: Record<string, any> = {}) => ({
      rowNumber: n,
      fullName: `Import Student ${n}`,
      email,
      phone: '0911000000',
      gender: 'Female',
      dateOfBirth: '2011-01-01',
      academicYear: importYear.code,
      gradeLevel: `Grade ${gradeNumber}`,
      sectionName: `IMP-${tag}`,
      subjects: [],
      errors: [],
      isDuplicate: false,
      ...overrides,
    });

    beforeAll(async () => {
      if (!(await prisma.role.findUnique({ where: { code: ActorCode.ACT_11 } }))) {
        await prisma.role.create({ data: { code: ActorCode.ACT_11, name: 'Student' } });
      }
      importYear = await prisma.academicYear.create({
        data: { code: `IMP-${tag}`, name: `Import ${tag}`, startDate: new Date('2026-09-01'), endDate: new Date('2027-07-01'), isCurrent: true },
      });
      historyYear = await prisma.academicYear.create({
        data: { code: `HIS-${tag}`, name: `History ${tag}`, startDate: new Date('2020-09-01'), endDate: new Date('2021-07-01'), isCurrent: false },
      });
      importGrade = await activeGrade(gradeNumber);
      bareGrade = await activeGrade(gradeNumber + 1);
      await prisma.curriculum.createMany({
        data: [
          { academicYearId: importYear.id, gradeId: importGrade.id, subjectId: math.id, semester: 'Both', weeklyPeriods: 5 },
          { academicYearId: importYear.id, gradeId: importGrade.id, subjectId: retired.id, semester: 'Both', weeklyPeriods: 1 },
        ],
      });
      records = new AcademicRecordsService(prisma, audit as any, mailer as any);
    });

    afterAll(async () => {
      // keep the shared test DB tidy for other suites that resolve "the current year"
      await prisma.academicYear.update({ where: { id: importYear.id }, data: { isCurrent: false } });
    });

    it('current-year rows create the student, enrollment and curriculum course registrations; re-imports never duplicate', async () => {
      const email = `import1.${tag}@example.test`;
      const first = await records.commitExcelImport([row(2, email)] as any, caller);
      expect(first.results[0]).toMatchObject({ status: 'Created' });

      const person = await prisma.person.findFirst({ where: { primaryEmail: email }, include: { student: true } });
      const enrollments = await prisma.studentEnrollment.findMany({ where: { studentId: person!.student!.id } });
      expect(enrollments).toHaveLength(1);
      const regs = await prisma.studentCourseRegistration.findMany({ where: { studentEnrollmentId: enrollments[0]!.id } });
      expect(regs.map((r) => `${r.subjectId}:${r.semester}`).sort()).toEqual(
        [`${math.id}:Semester 1`, `${math.id}:Semester 2`].sort(), // inactive subject excluded
      );

      const again = await records.commitExcelImport([row(2, email.toUpperCase())] as any, caller);
      expect(again.results[0]).toMatchObject({ status: 'UpdatedRecord' });
      expect(await prisma.person.count({ where: { primaryEmail: { equals: email, mode: 'insensitive' } } })).toBe(1);
      expect(await prisma.studentEnrollment.count({ where: { studentId: person!.student!.id } })).toBe(1);
      expect(await prisma.studentCourseRegistration.count({ where: { studentEnrollmentId: enrollments[0]!.id } })).toBe(2);
    });

    it('historical rows import without requiring current-year curriculum and register no current courses', async () => {
      const email = `import2.${tag}@example.test`;
      const res = await records.commitExcelImport(
        [row(3, email, { academicYear: historyYear.code, gradeLevel: `Grade ${gradeNumber + 1}`, sectionName: undefined })] as any,
        caller,
      );
      expect(res.results[0]).toMatchObject({ status: 'Created' });
      const person = await prisma.person.findFirst({ where: { primaryEmail: email }, include: { student: true } });
      expect(await prisma.studentCourseRegistration.count({ where: { studentId: person!.student!.id } })).toBe(0);
    });

    it('current-year rows fail cleanly (nothing created) when the grade curriculum is missing', async () => {
      const email = `import3.${tag}@example.test`;
      const res = await records.commitExcelImport(
        [row(4, email, { gradeLevel: `Grade ${gradeNumber + 1}`, sectionName: `NEW-${tag}` })] as any,
        caller,
      );
      expect(res.failedCount).toBe(1);
      expect(res.results[0]!.error).toMatch(/No courses are configured in the curriculum for .* in academic year Import/);
      expect(await prisma.person.count({ where: { primaryEmail: email } })).toBe(0);
      expect(await prisma.section.count({ where: { name: `NEW-${tag}` } })).toBe(0);
    });
  });

  it('logout, revocation, suspension and role changes take effect across API instances immediately', async () => {
    const person = await makePerson('MultiInstance');
    const user = await prisma.userAccount.create({
      data: { personId: person.id, username: `multi.${tag}`, passwordHash: 'x', status: 'Active' },
    });
    const baseRole = await prisma.role.create({ data: { code: `T_${tag}`, name: `Teacher ${tag}` } });
    await prisma.userRole.create({ data: { userId: user.id, roleId: baseRole.id } });
    const config = { get: vi.fn().mockReturnValue('test') } as any;
    const instanceA = new SessionService(config, prisma);
    const instanceB = new SessionService(config, prisma);
    const create = () =>
      instanceA.createSession({ userId: user.id, personId: person.id, actorCode: ActorCode.ACT_08, roles: [], permissions: [] });

    // Logout on instance A is honoured by instance B even with a warm cache.
    const s1 = await create();
    await instanceB.getSession(s1.id);
    await instanceB.getSession(s1.id);
    await instanceA.revokeSession(s1.id);
    await expect(instanceB.getSession(s1.id)).rejects.toThrow();

    // Password change / security revocation of all sessions.
    const s2 = await create();
    await instanceB.getSession(s2.id);
    await instanceA.revokeAllUserSessions(user.id, 'PasswordChanged');
    await expect(instanceB.getSession(s2.id)).rejects.toThrow();

    // Account status and role changes made elsewhere are visible on the next request.
    const s3 = await create();
    const before = await instanceB.getSession(s3.id);
    expect(before.accountStatus).toBe('Active');
    await prisma.userAccount.update({ where: { id: user.id }, data: { status: 'Suspended' } });
    expect((await instanceB.getSession(s3.id)).accountStatus).toBe('Suspended');

    const role = await prisma.role.create({ data: { code: `R_${tag}`, name: `Role ${tag}` } });
    await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
    expect((await instanceB.getSession(s3.id)).roles).toContain(`R_${tag}`);
  });

  it('schema.prisma matches the migrated database (no drift: future migrations will not drop indexes)', () => {
    const prismaCli = path.resolve(import.meta.dirname, '../../node_modules/prisma/build/index.js');
    // --exit-code: 0 = no difference, 2 = differences found
    const out = execFileSync(
      process.execPath,
      [prismaCli, 'migrate', 'diff', '--from-url', TEST_URL, '--to-schema-datamodel', 'prisma/schema.prisma', '--script'],
      { cwd: path.resolve(import.meta.dirname, '../..'), encoding: 'utf8', env: { ...process.env, DATABASE_URL: TEST_URL, DIRECT_URL: TEST_URL } },
    );
    // Ids are generated by the Prisma client (@default(uuid())) so inserts never depend on a DB
    // default (databases created with `db push` have none). Migrated databases may additionally keep
    // a gen_random_uuid() default on "id" as a safety net for raw SQL; that is the only tolerated
    // difference. Anything else (an index, constraint, column or type) is drift.
    const statements = out
      .replace(/--.*$/gm, '')
      .split(';')
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const unexpected = statements.filter((s) => !/^ALTER TABLE "[a-z_]+" ALTER COLUMN "id" DROP DEFAULT$/.test(s));
    expect(unexpected).toEqual([]);
  }, 60_000);

  it('creates academic records, course registrations and Keleme rows when the DB has no id default (db push databases)', async () => {
    // Reproduces "Null constraint violation on the fields: (`id`)": drop the defaults temporarily.
    const tables = ['student_academic_record', 'course_registration', 'keleme_conversation'];
    for (const t of tables) {
      await prisma.$executeRawUnsafe(`ALTER TABLE "${t}" ALTER COLUMN "id" DROP DEFAULT`);
    }
    try {
      const student = await makeStudent('NoDefaultId');
      const record = await prisma.studentAcademicRecord.create({
        data: {
          studentId: student.id, academicYear: '2025-2026', grade: 'Grade 9',
          semester: 'Semester 1', sourceType: 'MAFED', subjectsJson: [],
        },
      });
      expect(record.id).toMatch(/^[0-9a-f-]{36}$/);

      const enrollment = await prisma.studentEnrollment.create({
        data: { studentId: student.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10A.id, status: 'Active' },
      });
      await prisma.studentCourseRegistration.create({
        data: {
          studentId: student.id, studentEnrollmentId: enrollment.id, academicYearId: curYear.id,
          gradeId: g10.id, sectionId: sec10A.id, subjectId: math.id, semester: 'Semester 1',
        },
      });
      expect(await prisma.studentCourseRegistration.count({ where: { studentEnrollmentId: enrollment.id } })).toBe(1);

      // The backfill migration must not rely on DB defaults either.
      const backfillStudent = await makeStudent('NoDefaultBackfill');
      const backfillEnrollment = await prisma.studentEnrollment.create({
        data: { studentId: backfillStudent.id, academicYearId: curYear.id, gradeId: g10.id, sectionId: sec10A.id, status: 'Active' },
      });
      await prisma.$executeRawUnsafe(`ALTER TABLE "course_registration" ALTER COLUMN "updated_at" DROP DEFAULT`);
      try {
        const sql = readFileSync(
          path.resolve(import.meta.dirname, '../../prisma/migrations/20261204000022_enrollment_integrity_and_performance_indexes/migration.sql'),
          'utf8',
        );
        await prisma.$executeRawUnsafe(sql.slice(sql.indexOf('INSERT INTO "course_registration"')));
      } finally {
        await prisma.$executeRawUnsafe(`ALTER TABLE "course_registration" ALTER COLUMN "updated_at" SET DEFAULT now()`);
      }
      expect(await prisma.studentCourseRegistration.count({ where: { studentEnrollmentId: backfillEnrollment.id } })).toBeGreaterThan(0);

      const owner = await prisma.userAccount.create({
        data: { personId: (await makePerson('KelemeOwner')).id, username: `keleme.${tag}`, passwordHash: 'x', status: 'Active' },
      });
      const conversation = await prisma.kelemeConversation.create({
        data: { ownerUserId: owner.id, actorCode: ActorCode.ACT_08, title: 'Regression', expiresAt: new Date(Date.now() + 86_400_000) },
      });
      expect(conversation.id).toBeTruthy();
    } finally {
      for (const t of tables) {
        await prisma.$executeRawUnsafe(`ALTER TABLE "${t}" ALTER COLUMN "id" SET DEFAULT gen_random_uuid()`);
      }
    }
  });
});
