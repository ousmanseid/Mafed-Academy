/**
 * Real-PostgreSQL test of what happens to a student's records from Grade 11 to leaving: registers per grade, transfer
 * history, transcript, transfer, graduation and certificate. Opt-in like bulk-progression.db.spec.ts.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { bumpSyncEpoch } from '../../src/common/sync-epoch.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { StudentCaseService } from '../../src/examinations/student-case.service.js';
import { YearResultsService } from '../../src/examinations/year-results.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { OfficialDocumentsService } from '../../src/student-records/official-documents.service.js';
import { StudentServicesService } from '../../src/student-services/student-services.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('student records workflow (isolated test DB)', () => {
  let prisma: PrismaService;
  let years: YearResultsService;
  let cases: StudentCaseService;
  let docs: OfficialDocumentsService;
  let requests: StudentServicesService;
  let registrar: any;
  let director: any;
  const tag = randomUUID().slice(0, 5);
  const grade: Record<number, string> = {};
  const year: Record<number, { id: string; terms: string[] }> = {};
  let subjects: string[];

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    years = new YearResultsService(prisma);
    cases = new StudentCaseService(prisma, audit, years);
    docs = new OfficialDocumentsService(prisma, audit, new StudentAcademicResultsService(prisma, years));
    requests = new StudentServicesService(prisma, audit);
    const holder = async (code: string) => {
      const r = await prisma.userRole.findFirstOrThrow({ where: { revokedAt: null, role: { code } }, include: { user: true } });
      return { userId: r.userId, personId: r.user.personId, actorCode: code };
    };
    registrar = await holder('ACT-04');
    director = await holder('ACT-03');
    for (const g of await prisma.grade.findMany()) if (g.name === `Grade ${g.gradeNumber}`) grade[g.gradeNumber] = g.id;
    const all = await prisma.subject.findMany({ where: { isActive: true } });
    subjects = [all.find((s) => /math/i.test(s.name))!.id, all.find((s) => /english/i.test(s.name))!.id];
    for (const y of [2050, 2051]) {
      const row = await prisma.academicYear.create({ data: { code: `${tag}${y}`, name: `${tag} ${y}`, startDate: new Date(`${y}-09-01`), endDate: new Date(`${y + 1}-07-01`), status: 'Planned' } });
      const terms = [];
      for (const n of [1, 2]) terms.push((await prisma.term.create({ data: { academicYearId: row.id, name: `Semester ${n}`, sequenceNo: n, startDate: new Date(`${y}-09-01`), endDate: new Date(`${y + 1}-07-01`) } })).id);
      year[y] = { id: row.id, terms };
    }
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  const newStudent = async () => {
    const person = await prisma.person.create({ data: { firstName: 'Records', middleName: 'Test', lastName: randomUUID().slice(0, 6), gender: 'Female', primaryPhone: '0900000000' } });
    return (await prisma.student.create({ data: { personId: person.id, studentCode: `R/${randomUUID().slice(0, 10)}`, enrolledByUserId: registrar.userId, currentLifecycleStatus: 'Active' } })).id;
  };
  const enroll = async (studentId: string, y: number, g: number, admissionSemester = 1) => {
    const e = await prisma.studentEnrollment.create({ data: { studentId, academicYearId: year[y]!.id, gradeId: grade[g]!, status: 'Active', admissionSemester, enrolledAt: new Date(`${y}-09-02`) } });
    await prisma.studentCourseRegistration.createMany({
      data: [1, 2].filter((s) => s >= admissionSemester).flatMap((s) => subjects.map((subjectId) => ({ studentId, studentEnrollmentId: e.id, academicYearId: year[y]!.id, gradeId: grade[g]!, subjectId, semester: `Semester ${s}` }))),
    });
    return e.id;
  };
  const publish = async (enrollmentId: string, y: number, g: number, semester: 1 | 2, scores: number[]) => {
    const exam = await prisma.examination.create({ data: { academicYearId: year[y]!.id, termId: year[y]!.terms[semester - 1]!, gradeId: grade[g]!, name: `${tag} S${semester}`, examWindowStart: new Date(`${y}-12-01`), examWindowEnd: new Date(`${y}-12-20`), status: 'Closed' } });
    const pub = await prisma.resultPublication.create({ data: { examinationId: exam.id, gradeId: grade[g]!, publishedByUserId: registrar.userId } });
    await prisma.publishedResult.createMany({ data: subjects.map((subjectId, i) => ({ resultPublicationId: pub.id, studentEnrollmentId: enrollmentId, subjectId, finalScore: scores[i]! })) });
    bumpSyncEpoch('results');
  };
  const request = async (studentId: string, docType: string) => {
    const r = await requests.requestDocument({ studentId, docType } as any, registrar);
    await requests.transitionDocumentRequest(r.id, { status: 'Processing' } as any, registrar);
    return r.id;
  };

  it('keeps one register per grade, averages a mid-year transfer on both semesters, and issues a transcript when they move on', async () => {
    const id = await newStudent();
    await prisma.studentAcademicRecord.create({
      data: {
        studentId: id, academicYearId: year[2050]!.id, academicYear: `${tag} 2050`, gradeId: grade[10]!, grade: 'Grade 10', schoolName: 'Earlier School', sourceType: 'TransferHistorical', semester: 'Semester 1',
        subjectsJson: subjects.map((subjectId) => ({ subjectId, subjectName: subjectId, score: 75, maxMarks: 100 })), totalMarks: 150, maxTotalMarks: 200, averageMarks: 75, semesterRank: '7 / 40',
      },
    });
    const g10 = await enroll(id, 2050, 10, 2);
    await publish(g10, 2050, 10, 2, [80, 80]);
    const { row } = await years.forEnrollment({ id: g10, academicYearId: year[2050]!.id, gradeId: grade[10]!, status: 'Active' });
    expect(row!.yearly).toMatchObject({ average: 77.5, total: 155, averageBasis: 'with_previous_school' });
    expect(row!.semester1.previousSchool).toMatchObject({ schoolName: 'Earlier School', total: 150, rank: '7 / 40' });
    // Studying in Grade 10: no register of a later grade exists.
    expect((await years.forStudentAll(id)).registers.map((r) => r.enrollmentId)).toEqual([g10]);

    await prisma.studentEnrollment.update({ where: { id: g10 }, data: { status: 'Completed' } });
    const g11 = await enroll(id, 2051, 11);
    await publish(g11, 2051, 11, 1, [60, 70]);
    const all = await years.forStudentAll(id);
    expect(all.registers.map((r) => [r.enrollmentId, r.table?.gradeName])).toEqual([[g10, 'Grade 10'], [g11, 'Grade 11']]);

    // Only the Director's approval ends the enrollment.
    const c = await cases.openLeaving({ studentId: id, kind: 'Transfer', reason: 'The family moves to Hawassa', destinationSchool: 'Hawassa School' }, registrar);
    expect((await prisma.studentEnrollment.findUniqueOrThrow({ where: { id: g11 } })).status).toBe('Active');
    await expect(cases.openLeaving({ studentId: id, kind: 'Withdrawal', reason: 'A second case at once' }, registrar)).rejects.toThrow(/already waiting/);
    await cases.decide(c.id, 'Approved', undefined, director);
    await expect(cases.decide(c.id, 'Rejected', 'Too late now', director)).rejects.toThrow(/already decided/);
    const after = await prisma.student.findUniqueOrThrow({ where: { id }, include: { enrollments: true } });
    expect(after.currentLifecycleStatus).toBe('Transferred_Out');
    expect(Object.fromEntries(after.enrollments.map((e) => [e.id, e.status]))).toEqual({ [g10]: 'Completed', [g11]: 'TransferredOut' });
    expect(await prisma.publishedResult.count({ where: { studentEnrollmentId: { in: [g10, g11] } } })).toBe(4);
    expect((await years.forStudentAll(id)).registers).toHaveLength(2);

    await expect(requests.requestDocument({ studentId: id, docType: 'GraduationCertificate' } as any, registrar)).rejects.toThrow(/graduation is approved/);
    const req = await request(id, 'Transcript');
    await expect(requests.transitionDocumentRequest(req, { status: 'Issued' } as any, registrar)).rejects.toThrow(/Director approves/);
    await expect(docs.approve(req, director)).rejects.toThrow(/not verified/);
    await docs.verify(req, { reviewed: true }, registrar);
    const issued = await docs.approve(req, director);
    const doc = await docs.getIssued(issued.documentId, director);
    expect(doc.documentNumber).toMatch(/^MA-TR-\d{4}-\d{6}$/);
    expect(doc.content.years.map((y) => [y.grade, y.annualAverage])).toEqual([['Grade 10', 77.5], ['Grade 11', null]]);
    expect(await docs.verifyPublic(doc.verificationCode)).toMatchObject({ valid: true, documentNumber: doc.documentNumber });
    expect(await docs.verifyPublic('AAAAA-BBBBB-CCCCC-DDDDD')).toMatchObject({ valid: false });
    await expect(prisma.$executeRaw`UPDATE official_document SET content_json = '{}'::jsonb WHERE id = ${issued.documentId}::uuid`).rejects.toThrow();
    await expect(prisma.$executeRaw`DELETE FROM official_document WHERE id = ${issued.documentId}::uuid`).rejects.toThrow();
    // For the printed-page check outside this test.
    if (process.env.MAFED_DOC_DUMP) (await import('node:fs')).writeFileSync(`${process.env.MAFED_DOC_DUMP}/transcript.json`, JSON.stringify(doc));
    await docs.revoke(issued.documentId, 'Issued for this test', director);
    expect(await docs.verifyPublic(doc.verificationCode)).toMatchObject({ valid: false, message: expect.stringMatching(/revoked/) });
  }, 60_000);

  it('graduates only a complete Grade 12 that the Director approved, then allows the certificate', async () => {
    const id = await newStudent();
    const g12 = await enroll(id, 2050, 12);
    await publish(g12, 2050, 12, 1, [70, 80]);
    const d = await prisma.annualAcademicDecision.create({ data: { studentEnrollmentId: g12, studentId: id, academicYearId: year[2050]!.id, gradeId: grade[12]!, decisionOutcome: 'Pass', status: 'Passed' } });
    const early = await cases.openGraduations({ decisionIds: [d.id] }, registrar);
    expect(early.results[0]).toMatchObject({ success: false, reason: expect.stringMatching(/both semesters/) });
    await publish(g12, 2050, 12, 2, [90, 80]);
    expect(await cases.openGraduations({ decisionIds: [d.id] }, registrar)).toMatchObject({ succeeded: 1 });
    expect((await prisma.student.findUniqueOrThrow({ where: { id } })).currentLifecycleStatus).toBe('Active');
    const c = await prisma.studentStatusCase.findFirstOrThrow({ where: { studentId: id } });
    await cases.decide(c.id, 'Approved', undefined, director);
    const after = await prisma.student.findUniqueOrThrow({ where: { id }, include: { enrollments: true } });
    expect(after.currentLifecycleStatus).toBe('Graduated');
    expect(after.enrollments[0]).toMatchObject({ status: 'Completed', graduatedAt: expect.any(Date) });

    const req = await request(id, 'GraduationCertificate');
    await docs.verify(req, { reviewed: true }, registrar);
    const issued = await docs.approve(req, director);
    const doc = await docs.getIssued(issued.documentId, director);
    expect(doc.documentNumber).toMatch(/^MA-GC-/);
    expect(doc.content.years).toHaveLength(1);
    if (process.env.MAFED_DOC_DUMP) (await import('node:fs')).writeFileSync(`${process.env.MAFED_DOC_DUMP}/certificate.json`, JSON.stringify(doc));
    const audited = await prisma.auditLog.findMany({ where: { targetId: { in: [c.id, req] } }, select: { action: true } });
    expect(audited.map((a) => a.action)).toEqual(expect.arrayContaining(['STUDENT_GRADUATION_VERIFIED', 'STUDENT_GRADUATION_APPROVED', 'DOCUMENT_REQUEST_VERIFIED', 'DOCUMENT_REQUEST_ISSUED']));
    // Another request while the first certificate is valid cannot be issued.
    const again = await request(id, 'GraduationCertificate');
    await docs.verify(again, { reviewed: true }, registrar);
    await expect(docs.approve(again, director)).rejects.toThrow(/already has a valid/);
  }, 60_000);
});
