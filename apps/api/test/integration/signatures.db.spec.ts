/**
 * Real-PostgreSQL test of signatures: a signature shows only on a record its owner approved, and lapses when the
 * record changes. Opt-in like bulk-progression.db.spec.ts.
 */
import { randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { YearResultsService } from '../../src/examinations/year-results.service.js';
import { FeeBillingService } from '../../src/finance/fee-billing.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { AUTO_SIGN_KEY } from '../../src/signatures/director-auto-sign.js';
import { SignaturesService } from '../../src/signatures/signatures.service.js';
import { OfficialDocumentsService } from '../../src/student-records/official-documents.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

function png(value: number, { width = 60, height = 20, colourType = 6 } = {}): string {
  const chunk = (type: string, data: Buffer) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    return Buffer.concat([size, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, colourType, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 4, value)])));
  const file = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('tEXt', Buffer.from('Comment\0hidden')), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
  return `data:image/png;base64,${file.toString('base64')}`;
}

describe.skipIf(!isIsolatedLocalDb)('signatures on printed documents (isolated test DB)', () => {
  let prisma: PrismaService;
  let signatures: SignaturesService;
  let docs: OfficialDocumentsService;
  let who: Record<'director' | 'registrar' | 'finance' | 'head', any>;
  let year: { id: string; terms: string[] };
  let grade: { id: string };
  let subjects: string[];
  const tag = randomUUID().slice(0, 5);

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    const results = new StudentAcademicResultsService(prisma, new YearResultsService(prisma));
    const billing = new FeeBillingService(prisma, audit, null as any, null as any, null as any);
    signatures = new SignaturesService(prisma, audit, results, billing);
    docs = new OfficialDocumentsService(prisma, audit, results);
    // Fresh accounts, so that the test can run again on the same copy.
    const staff = async (actorCode: string) => {
      const p = await prisma.person.create({ data: { firstName: `S${actorCode.slice(4)}`, middleName: 'Test', lastName: tag, gender: 'Female', primaryPhone: '0900000000' } });
      const u = await prisma.userAccount.create({ data: { personId: p.id, username: `s${randomUUID().slice(0, 12)}`, passwordHash: 'x', status: 'Active' } });
      return { userId: u.id, personId: p.id, actorCode, appointments: [] };
    };
    who = { director: await staff('ACT-03'), registrar: await staff('ACT-04'), finance: await staff('ACT-07'), head: { ...(await staff('ACT-08')), roles: ['ACT-08', 'ACT-10'] } };
    await expect(signatures.saveMine(png(9), { ...who.head, roles: ['ACT-08'] })).rejects.toThrow(/does not sign/);
    grade = await prisma.grade.findFirstOrThrow({ where: { name: 'Grade 11' } });
    const all = await prisma.subject.findMany({ where: { isActive: true } });
    subjects = [all.find((s) => /math/i.test(s.name))!.id, all.find((s) => /english/i.test(s.name))!.id];
    const row = await prisma.academicYear.create({ data: { code: tag, name: `${tag} 2019`, startDate: new Date('2019-09-01'), endDate: new Date('2020-07-01'), status: 'Planned' } });
    const terms: string[] = [];
    for (const n of [1, 2]) terms.push((await prisma.term.create({ data: { academicYearId: row.id, name: `Semester ${n}`, sequenceNo: n, startDate: new Date('2019-09-01'), endDate: new Date('2020-07-01') } })).id);
    year = { id: row.id, terms };
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  it('keeps only a real signature picture, only for the person themself, and keeps older versions', async () => {
    const { registrar } = who;
    for (const bad of [undefined, 'x', 'data:image/svg+xml;base64,PHN2Zz4=', png(0), png(9, { colourType: 2 }), png(9, { width: 900 })]) await expect(signatures.saveMine(bad, registrar)).rejects.toThrow(/signature/i);
    await expect(signatures.saveMine(png(9), { ...registrar, actorCode: 'ACT-11' })).rejects.toThrow(/does not sign/);
    const first = await signatures.saveMine(png(9), registrar);
    expect(Buffer.from(first.signature!.image.split(',')[1]!, 'base64').toString('latin1')).not.toContain('hidden');
    const saved = Buffer.from(first.signature!.image.split(',')[1]!, 'base64');
    expect(saved.readUInt32BE(29)).toBe(crc32(saved.subarray(12, 29))); // the file sent had a wrong checksum
    await signatures.saveMine(png(10), registrar);
    const rows = await prisma.userSignature.findMany({ where: { userId: registrar.userId }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => Boolean(r.replacedAt))).toEqual([true, false]);
    // Saved at the same moment from two windows: still one in use.
    await Promise.allSettled([signatures.saveMine(png(11), registrar), signatures.saveMine(png(12), registrar)]);
    expect(await prisma.userSignature.count({ where: { userId: registrar.userId, replacedAt: null, removedAt: null } })).toBe(1);
  });

  it('shows each signature on results only after that person approved, and drops the Director when marks change', async () => {
    const { director, registrar, head } = who;
    const p = await prisma.person.create({ data: { firstName: 'Sig', middleName: 'Test', lastName: tag, gender: 'Female', primaryPhone: '0900000000' } });
    const student = await prisma.student.create({ data: { personId: p.id, studentCode: `S/${randomUUID().slice(0, 10)}`, enrolledByUserId: registrar.userId, currentLifecycleStatus: 'Active' } });
    const account = await prisma.userAccount.create({ data: { personId: p.id, username: `s${randomUUID().slice(0, 12)}`, passwordHash: 'x', status: 'Active' } });
    const session: any = { userId: account.id, personId: p.id, actorCode: 'ACT-11' };
    const enrollment = await prisma.studentEnrollment.create({ data: { studentId: student.id, academicYearId: year.id, gradeId: grade.id, status: 'Active', admissionSemester: 1, enrolledAt: new Date('2019-09-02') } });
    await prisma.studentCourseRegistration.createMany({ data: [1, 2].flatMap((n) => subjects.map((subjectId) => ({ studentId: student.id, studentEnrollmentId: enrollment.id, academicYearId: year.id, gradeId: grade.id, subjectId, semester: `Semester ${n}` }))) });
    const section = await prisma.section.findFirstOrThrow({ where: { gradeId: grade.id } });
    const publish = async (semester: number, headApproves: boolean) => {
      const exam = await prisma.examination.create({ data: { academicYearId: year.id, termId: year.terms[semester - 1]!, gradeId: grade.id, name: `${tag} S${semester}`, examWindowStart: new Date('2019-12-01'), examWindowEnd: new Date('2019-12-20'), status: 'Closed' } });
      if (headApproves) {
        const sheet = await prisma.markSubmission.create({ data: { examinationId: exam.id, sectionId: section.id, subjectId: subjects[0]!, submittedByUserId: registrar.userId, status: 'Published' } });
        await prisma.markApproval.create({ data: { markSubmissionId: sheet.id, approvalStage: 'HeadOfGrade', approverUserId: head.userId, decision: 'Approved' } });
      }
      const pub = await prisma.resultPublication.create({ data: { examinationId: exam.id, gradeId: grade.id, publishedByUserId: registrar.userId } });
      await prisma.publishedResult.createMany({ data: subjects.map((subjectId) => ({ resultPublicationId: pub.id, studentEnrollmentId: enrollment.id, subjectId, finalScore: 70 })) });
      return { exam, pub };
    };
    const seen = async () => {
      const r = (await signatures.forStudentResults(session))[enrollment.id]!;
      return { semesters: r.semesters, ...Object.fromEntries(r.lines.map((l) => [l.role, l.image ? 'picture' : l.signed ? 'name' : 'none'])) };
    };
    const row = async (semester: number) => (await signatures.waiting(director)).results.find((r) => r.academicYear === `${tag} 2019` && r.semester === semester)!;

    expect((await signatures.forStudentResults(session))[enrollment.id]).toEqual({ semesters: [], lines: [] });
    const s1 = await publish(1, true);
    // The Head of Grade approved but has no signature yet: the name only. The Director did nothing: nothing.
    expect(await seen()).toEqual({ semesters: [1], 'Head of Grade': 'name', Registrar: 'picture', 'School Director': 'none' });
    await signatures.saveMine(png(20), head);
    expect(await seen()).toMatchObject({ 'Head of Grade': 'picture' });

    const waiting = await row(1);
    const request = { kind: 'Results', registerId: waiting.registerId, semester: 1, publishedAt: waiting.publishedAt.toISOString() };
    await expect(signatures.sign(request, director)).rejects.toThrow(/Add your signature/);
    await signatures.saveMine(png(30), director);
    expect(await seen()).toMatchObject({ 'School Director': 'none' }); // a signature alone signs nothing
    await expect(signatures.sign({ ...request, publishedAt: new Date(0).toISOString() }, director)).rejects.toThrow(/changed/);
    await signatures.sign(request, director);
    expect(await seen()).toMatchObject({ semesters: [1], 'School Director': 'picture' });
    expect((await row(1)).state).toBe('Signed');

    // Semester 2 is out without the Head of Grade or the Director: neither covers the whole page any more.
    await publish(2, false);
    expect(await seen()).toEqual({ semesters: [1, 2], 'Head of Grade': 'none', Registrar: 'picture', 'School Director': 'none' });
    const second = await row(2);
    await signatures.sign({ kind: 'Results', registerId: second.registerId, semester: 2, publishedAt: second.publishedAt.toISOString() }, director);
    expect(await seen()).toMatchObject({ 'School Director': 'picture' });

    // A corrected mark is a new publication: the Director has not seen it.
    await prisma.resultPublication.update({ where: { id: s1.pub.id }, data: { isCurrent: false } });
    await prisma.resultPublication.create({ data: { examinationId: s1.exam.id, gradeId: grade.id, versionNo: 2, publishedByUserId: registrar.userId } });
    expect(await seen()).toMatchObject({ 'School Director': 'none' });
    expect((await row(1)).state).toBe('Changed');

    // Others cannot read them, nor a teacher outside the grade.
    await expect(signatures.forStudentResults({ ...session, actorCode: 'ACT-12' }, student.id)).rejects.toThrow();
    await expect(signatures.forRegister(head, { academicYearId: year.id, gradeId: grade.id })).rejects.toThrow(/outside your classes/);
    expect((await signatures.forRegister(registrar, { academicYearId: year.id, gradeId: grade.id })).semesters).toEqual([1, 2]);

    // The official transcript: the Registrar at once, the Director after signing it.
    const { requestId } = await docs.start({ studentId: student.id, docType: 'Transcript' }, registrar);
    const issued: any = await docs.verify(requestId, { reviewed: true, issue: true }, registrar);
    const on = async () => (await docs.getIssued(issued.documentId, session)).signatures.map((l) => Boolean(l.image));
    expect(await on()).toEqual([true, false]);
    await signatures.sign({ kind: 'OfficialDocument', ids: [issued.documentId] }, director);
    expect(await on()).toEqual([true, true]);
    await expect(signatures.sign({ kind: 'OfficialDocument', ids: [issued.documentId] }, director)).rejects.toThrow(/changed/);
    if (process.env.MAFED_DOC_DUMP) (await import('node:fs')).writeFileSync(`${process.env.MAFED_DOC_DUMP}/signed.json`, JSON.stringify(await docs.getIssued(issued.documentId, session)));

    // With the Director's own permission the next one is signed at once; nobody can give it for them.
    const next = async () => {
      const r = await docs.start({ studentId: student.id, docType: 'Transcript' }, registrar);
      const d: any = await docs.verify(r.requestId, { reviewed: true, issue: true }, registrar);
      return (await docs.getIssued(d.documentId, session)).signatures.map((l) => Boolean(l.image));
    };
    const role = await prisma.role.findUniqueOrThrow({ where: { code: 'ACT-03' } });
    await prisma.userRole.create({ data: { userId: director.userId, roleId: role.id } });
    await expect(signatures.setAutoSign(true, registrar)).rejects.toThrow(/Only the School Director/);
    await prisma.systemConfig.deleteMany({ where: { key: AUTO_SIGN_KEY } });
    await prisma.systemConfig.create({ data: { key: AUTO_SIGN_KEY, category: 'Signatures', valueJson: { userId: director.userId }, updatedByUserId: registrar.userId } });
    expect(await next()).toEqual([true, false]);
    await signatures.setAutoSign(true, director);
    expect((await signatures.waiting(director)).autoSign).toBe(true);
    expect(await next()).toEqual([true, true]);
    await signatures.setAutoSign(false, director);
    expect(await next()).toEqual([true, false]);
    await signatures.setAutoSign(true, director);

    // ID cards
    const card = await prisma.digitalIdCard.create({ data: { studentEnrollmentId: enrollment.id, cardSerial: `C${randomUUID().slice(0, 12)}`, qrTokenHash: 'a'.repeat(64) } });
    expect((await signatures.forIdCard(card.id))[0]!.signed).toBe(false);
    await signatures.sign({ kind: 'IdCard', ids: [card.id] }, director);
    expect((await signatures.forIdCard(card.id))[0]!.image).toBeTruthy();

    // Removed: off every document; what was approved stays approved.
    await signatures.removeMine(director);
    expect(await on()).toEqual([true, false]);
    expect(await prisma.systemConfig.count({ where: { key: AUTO_SIGN_KEY } })).toBe(0);
    expect((await signatures.forIdCard(card.id))[0]).toMatchObject({ signed: true, image: null });
    await expect(prisma.recordSignature.deleteMany({ where: { subjectId: card.id } })).rejects.toThrow(/append-only/);
  }, 60_000);

  it('signs a finance report for its figures only, and a receipt by whoever verified the payment', async () => {
    const { finance } = who;
    await signatures.saveMine(png(40), finance);
    const before = await signatures.forFinanceReport(year.id);
    expect(before.lines[0]!.signed).toBe(false);
    await expect(signatures.signFinanceReport(year.id, 'old', finance)).rejects.toThrow(/changed/);
    expect((await signatures.signFinanceReport(year.id, before.version, finance)).lines[0]!.image).toBeTruthy();
    const report = (signatures as any).billing.report;
    (signatures as any).billing.report = async (id: string) => ({ ...(await report.call((signatures as any).billing, id)), extra: 1 });
    expect((await signatures.forFinanceReport(year.id)).lines[0]).toMatchObject({ signed: false, image: null, note: expect.stringMatching(/changed/) });
    (signatures as any).billing.report = report;

    const receipt = async (provider: string) => {
      const payment = await prisma.payment.create({ data: { payerUserId: who.head.userId, provider, providerReference: randomUUID(), amount: 10, status: 'Verified', verifiedByUserId: finance.userId, verifiedAt: new Date() } });
      return (await prisma.receipt.create({ data: { receiptNumber: `R${randomUUID().slice(0, 12)}`, paymentId: payment.id, issuedToName: 'T', amountEtb: 10, coveredPeriodsJson: [] } })).id;
    };
    expect((await signatures.forReceipt(finance, await receipt('bank')))[0]!.image).toBeTruthy();
    expect((await signatures.forReceipt(finance, await receipt('chapa')))[0]).toMatchObject({ role: 'Finance Office', signed: false, image: null, note: expect.stringMatching(/automatically/) });
    await expect(signatures.forReceipt({ userId: randomUUID(), actorCode: 'ACT-11' } as any, await receipt('bank'))).rejects.toThrow();
  });
});
