/**
 * Real-PostgreSQL test of graduation by the Registrar, transfer requests with the 100 ETB document fee, transfer
 * transcripts, reissuing and former students. Opt-in like bulk-progression.db.spec.ts.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { bumpSyncEpoch } from '../../src/common/sync-epoch.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { StudentCaseService } from '../../src/examinations/student-case.service.js';
import { ChapaPaymentService } from '../../src/finance/chapa/chapa-payment.service.js';
import { PaymentAllocationService } from '../../src/finance/payment-allocation.service.js';
import { ReceiptService } from '../../src/finance/receipt.service.js';
import { FeeIntegrityService } from '../../src/finance/fee-integrity.service.js';
import { RefundAdjustmentService } from '../../src/finance/refund-adjustment.service.js';
import { YearResultsService } from '../../src/examinations/year-results.service.js';
import { FeeBillingService } from '../../src/finance/fee-billing.service.js';
import { StudentAcademicResultsService } from '../../src/portals/student-academic-results.service.js';
import { StudentPortalService } from '../../src/portals/student-portal.service.js';
import { OfficialDocumentsService } from '../../src/student-records/official-documents.service.js';
import { StudentExitService } from '../../src/student-records/student-exit.service.js';
import { StudentTransferService } from '../../src/student-records/student-transfer.service.js';
import { StudentServicesService } from '../../src/student-services/student-services.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('student graduation, transfer and former students (isolated test DB)', () => {
  let prisma: PrismaService;
  let cases: StudentCaseService;
  let docs: OfficialDocumentsService;
  let transfers: StudentTransferService;
  let exit: StudentExitService;
  let billing: FeeBillingService;
  let requests: StudentServicesService;
  let portal: StudentPortalService;
  let registrar: any;
  let director: any;
  const tag = randomUUID().slice(0, 5);
  const grade: Record<number, string> = {};
  let year: { id: string; terms: string[] };
  let subjects: string[];

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    const audit = new AuditLogService(prisma);
    const years = new YearResultsService(prisma);
    const results = new StudentAcademicResultsService(prisma, years);
    cases = new StudentCaseService(prisma, audit, years);
    docs = new OfficialDocumentsService(prisma, audit, results);
    transfers = new StudentTransferService(prisma, audit, cases, results);
    exit = new StudentExitService(prisma, audit, results);
    billing = new FeeBillingService(prisma, audit, null as any, null as any, null as any);
    requests = new StudentServicesService(prisma, audit);
    portal = new StudentPortalService(prisma, audit as any, null as any);
    const holder = async (code: string) => {
      const r = await prisma.userRole.findFirstOrThrow({ where: { revokedAt: null, role: { code } }, include: { user: true } });
      return { userId: r.userId, personId: r.user.personId, actorCode: code };
    };
    registrar = await holder('ACT-04');
    director = await holder('ACT-03');
    await prisma.systemConfig.deleteMany({ where: { key: 'students.director_approval' } });
    for (const g of await prisma.grade.findMany()) if (g.name === `Grade ${g.gradeNumber}`) grade[g.gradeNumber] = g.id;
    const all = await prisma.subject.findMany({ where: { isActive: true } });
    subjects = [all.find((s) => /math/i.test(s.name))!.id, all.find((s) => /english/i.test(s.name))!.id];
    const row = await prisma.academicYear.create({ data: { code: `${tag}`, name: `${tag} 2020`, startDate: new Date('2020-09-01'), endDate: new Date('2021-07-01'), status: 'Planned' } });
    const terms = [];
    for (const n of [1, 2]) terms.push((await prisma.term.create({ data: { academicYearId: row.id, name: `Semester ${n}`, sequenceNo: n, startDate: new Date('2020-09-01'), endDate: new Date('2021-07-01') } })).id);
    year = { id: row.id, terms };
  }, 60_000);
  afterAll(() => prisma?.$disconnect());

  const account = async (personId: string, actorCode: string) => {
    const u = await prisma.userAccount.create({ data: { personId, username: `x${randomUUID().slice(0, 12)}`, passwordHash: 'x', status: 'Active' } });
    return { userId: u.id, personId, actorCode } as any;
  };
  const person = (firstName: string) => prisma.person.create({ data: { firstName, middleName: 'Test', lastName: `L${randomUUID().slice(0, 6)}`, gender: 'Female', primaryPhone: '0900000000' } });
  const newStudent = async (g: number) => {
    const p = await person('Exit');
    const s = await prisma.student.create({ data: { personId: p.id, studentCode: `X/${randomUUID().slice(0, 10)}`, enrolledByUserId: registrar.userId, currentLifecycleStatus: 'Active' } });
    const e = await prisma.studentEnrollment.create({ data: { studentId: s.id, academicYearId: year.id, gradeId: grade[g]!, status: 'Active', admissionSemester: 1, enrolledAt: new Date('2020-09-02') } });
    await prisma.studentCourseRegistration.createMany({ data: [1, 2].flatMap((n) => subjects.map((subjectId) => ({ studentId: s.id, studentEnrollmentId: e.id, academicYearId: year.id, gradeId: grade[g]!, subjectId, semester: `Semester ${n}` }))) });
    return { id: s.id, code: s.studentCode, enrollmentId: e.id, session: await account(p.id, 'ACT-11') };
  };
  const guardianOf = async (studentId: string, academicAccess = true) => {
    const p = await person('Guardian');
    const g = await prisma.guardian.create({ data: { personId: p.id } });
    await prisma.parentStudentLink.create({ data: { guardianId: g.id, studentId, relationshipType: 'Mother', verificationStatus: 'Verified', isActive: true, academicAccess } });
    return account(p.id, 'ACT-12');
  };
  const publish = async (enrollmentId: string, g: number, semester: 1 | 2, scores: number[]) => {
    const exam = await prisma.examination.create({ data: { academicYearId: year.id, termId: year.terms[semester - 1]!, gradeId: grade[g]!, name: `${tag} S${semester}`, examWindowStart: new Date('2020-12-01'), examWindowEnd: new Date('2020-12-20'), status: 'Closed' } });
    const pub = await prisma.resultPublication.create({ data: { examinationId: exam.id, gradeId: grade[g]!, publishedByUserId: registrar.userId } });
    await prisma.publishedResult.createMany({ data: subjects.map((subjectId, i) => ({ resultPublicationId: pub.id, studentEnrollmentId: enrollmentId, subjectId, finalScore: scores[i]! })) });
    bumpSyncEpoch('results');
  };
  const input = { destinationSchool: 'Hawassa School', reason: 'The family moves to Hawassa' };
  const liveInvoices = (id: string) => prisma.invoice.findMany({ where: { transferRequestId: id, status: { not: 'Cancelled' } }, include: { invoiceItems: { include: { feeItem: true } } } });
  const pay = (invoiceId: string, amountEtb = 100) =>
    billing.recordManualPayment(invoiceId, { provider: 'bank', providerReference: `T${randomUUID().slice(0, 12)}`, amountEtb }, { userId: director.userId, actorCode: 'ACT-07' });
  const news = async (enrollmentId: string) => (await prisma.outboxEvent.findMany({ where: { eventType: 'student.news', aggregateId: enrollmentId } })).map((e) => (e.payload as any).news).sort();

  it('moves the request on when the fee is paid online, also when the catch-up job finishes it', async () => {
    const audit = new AuditLogService(prisma);
    const chapa: any = new ChapaPaymentService(prisma, audit, { status: () => ({ configured: true }) } as any, new PaymentAllocationService(prisma, audit), new ReceiptService(prisma, audit, { emit: async () => undefined, emitTx: async () => undefined, publish: async () => undefined, enqueue: async () => undefined } as any));
    const paid = async () => {
      const s = await newStudent(11);
      await publish(s.enrollmentId, 11, 1, [60, 70]);
      const t = await transfers.create(input, s.session);
      const [invoice] = await liveInvoices(t.id);
      const p = await prisma.payment.create({ data: { payerUserId: s.session.userId, studentId: s.id, invoiceId: invoice!.id, provider: 'chapa', providerReference: `MF${randomUUID().slice(0, 12)}`, amount: 100, currency: 'ETB', status: 'Verified' } });
      return { t, invoice: invoice!, payment: p };
    };
    const request = (id: string) => prisma.studentTransferRequest.findUniqueOrThrow({ where: { id } });

    const a = await paid();
    await Promise.all([chapa.settle(a.payment.id), chapa.settle(a.payment.id)]);
    expect(await request(a.t.id)).toMatchObject({ status: 'PAYMENT_VERIFIED', paidAt: expect.any(Date) });
    expect(await prisma.receipt.count({ where: { paymentId: a.payment.id } })).toBe(1);

    // Interrupted after the receipt: the status page sees it is unfinished.
    const b = await paid();
    const complete = chapa.completeOutcomes;
    chapa.completeOutcomes = async () => [];
    await chapa.settle(b.payment.id);
    chapa.completeOutcomes = complete;
    expect((await request(b.t.id)).status).toBe('PAYMENT_PENDING');
    await chapa.reconcile(b.payment.providerReference, 'sweep');
    expect((await request(b.t.id)).status).toBe('PAYMENT_VERIFIED');
  }, 60_000);

  it('takes a transfer from the request to the former student: one fee, paid before approval, completed by the Registrar', async () => {
    const s = await newStudent(11);
    await publish(s.enrollmentId, 11, 1, [60, 70]);
    const before = await billing.listInvoices({ q: s.code } as any);

    // Sent many times at once: one request, one invoice.
    const sent = await Promise.allSettled(Array.from({ length: 5 }, () => transfers.create(input, s.session)));
    expect(sent.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const t = (sent.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<any>).value;
    expect(t).toMatchObject({ status: 'PAYMENT_PENDING', requesterRole: 'Student', gradeName: 'Grade 11', transcript: { feeEtb: 100, paidAt: null } });
    const [invoice, ...more] = await liveInvoices(t.id);
    expect(more).toHaveLength(0);
    expect(Number(invoice!.totalAmountEtb)).toBe(100);
    expect(invoice!.invoiceItems[0]!.feeItem.category).toBe('DocumentProcessing');
    await expect(prisma.invoice.create({ data: { invoiceNumber: `D${randomUUID().slice(0, 8)}`, feeVersionId: invoice!.feeVersionId, studentEnrollmentId: s.enrollmentId, totalAmountEtb: 100, transferRequestId: t.id } })).rejects.toThrow();

    // Not a school fee: absent from the invoice list, tariffs and clearance.
    expect((await billing.listInvoices({ q: s.code } as any)).total).toBe(before.total);
    expect(JSON.stringify(await billing.listTariffs(year.id))).not.toContain('Document processing');
    expect((await exit.record(s.session)).outstandingEtb).toBe(0);

    // The fee stays exactly 100 ETB and is closed only with its request.
    await expect(billing.cancelInvoice(invoice!.id, 'Not wanted any more', director.userId)).rejects.toThrow(/fixed document fee/);
    const adjustments = new RefundAdjustmentService(prisma, new AuditLogService(prisma), null as any, null as any);
    await expect(adjustments.createAdjustment({ invoiceId: invoice!.id, adjustmentType: 'Waiver', amountEtb: 100, reason: 'Exempt this family please' } as any, director.userId)).rejects.toThrow(/fixed document fee/);
    const integrity: any = new FeeIntegrityService(prisma, new AuditLogService(prisma), null as any);
    expect(await integrity.findInvoiceIssues([invoice!.id])).toEqual([]);
    await expect(transfers.approve(t.id, {}, registrar)).rejects.toThrow(/not paid/);
    await expect(transfers.complete(t.id, {}, registrar)).rejects.toThrow(/Approve the transfer first/);
    await expect(cases.openLeaving({ studentId: s.id, kind: 'Withdrawal', reason: 'Another way out of school' }, registrar)).rejects.toThrow(/is open/);
    await pay(invoice!.id, 40);
    expect((await transfers.ofStudent(s.session)).items[0]!.status).toBe('PAYMENT_PENDING');
    await pay(invoice!.id, 60);
    expect((await transfers.ofStudent(s.session)).items[0]).toMatchObject({ status: 'PAYMENT_VERIFIED', transcript: { paidAt: expect.any(Date) } });
    await expect(pay(invoice!.id)).rejects.toThrow();
    // Payment alone changes nothing about the student.
    expect((await prisma.student.findUniqueOrThrow({ where: { id: s.id } })).currentLifecycleStatus).toBe('Active');

    const early = await docs.start({ docType: 'TransferTranscript', transferRequestId: t.id }, registrar);
    await expect(docs.verify(early.requestId, { reviewed: true, issue: true }, registrar)).rejects.toThrow(/not approved/);
    await transfers.approve(t.id, { effectiveDate: new Date().toISOString().slice(0, 10) }, registrar);
    await expect(transfers.cancel(t.id, undefined, s.session)).rejects.toThrow(/not possible/);
    const issued: any = await docs.verify(early.requestId, { reviewed: true, issue: true }, registrar);
    expect(issued.documentNumber).toMatch(/^MA-TT-\d{4}-\d{6}$/);
    const doc = await docs.getIssued(issued.documentId, s.session);
    expect(doc.content.transfer).toMatchObject({ destinationSchool: 'Hawassa School', lastGrade: 'Grade 11', requestNumber: t.requestNumber });
    expect(doc.content.years[0]!.semester1.value).toBe(65);
    expect(doc.content.issuedByRole).toBe('Registrar');
    if (process.env.MAFED_DOC_DUMP) (await import('node:fs')).writeFileSync(`${process.env.MAFED_DOC_DUMP}/transfer.json`, JSON.stringify(doc));

    const done = await Promise.allSettled([transfers.complete(t.id, {}, registrar), transfers.complete(t.id, {}, registrar)]);
    expect(done.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const after = await prisma.student.findUniqueOrThrow({ where: { id: s.id }, include: { enrollments: true } });
    expect(after.currentLifecycleStatus).toBe('Transferred_Out');
    expect(after.enrollments.map((e) => e.status)).toEqual(['TransferredOut']);
    expect(await prisma.studentStatusCase.count({ where: { studentId: s.id } })).toBe(1);
    expect(await prisma.publishedResult.count({ where: { studentEnrollmentId: s.enrollmentId } })).toBe(2);
    expect(await exit.record(s.session)).toMatchObject({ left: true, status: 'Transferred_Out', destinationSchool: 'Hawassa School', lastGrade: 'Grade 11', documents: [{ status: 'Valid' }] });
    expect((await exit.former({ q: s.code, status: 'Transferred_Out' })).items).toMatchObject([{ studentId: s.id, destinationSchool: 'Hawassa School', documents: 1 }]);
    expect((await transfers.list({ status: 'COMPLETED', q: t.requestNumber })).items).toHaveLength(1);

    // A former student has no class work.
    expect((await portal.getMyAssignments(s.session)) as any).toHaveLength(0);
    await expect(portal.submitMyAssignment(s.session, randomUUID(), { documentFileIds: [randomUUID()] })).rejects.toThrow(/Former students/);

    // A correction: the first stays on file as revoked, the second costs nothing.
    const redo = await docs.reissue(issued.documentId, 'Name spelled wrong', registrar);
    const second: any = await docs.verify(redo.requestId!, { reviewed: true, issue: true }, registrar);
    expect(await docs.verifyPublic(doc.verificationCode)).toMatchObject({ valid: false, message: expect.stringMatching(/revoked/) });
    const seen = await docs.verifyPublic((await docs.getIssued(second.documentId, registrar)).verificationCode);
    expect(seen).toMatchObject({ valid: true, documentNumber: second.documentNumber });
    expect(JSON.stringify(seen)).not.toMatch(/average|score|total|rank|dateOfBirth|guardian/i);
    expect(await liveInvoices(t.id)).toHaveLength(1);
    await expect(docs.verify((await docs.start({ docType: 'TransferTranscript', transferRequestId: t.id }, registrar)).requestId, { reviewed: true, issue: true }, registrar)).rejects.toThrow(/already issued/);

    const fee = (await exit.fees({ q: s.code })).items[0] as any;
    expect(fee).toMatchObject({ state: 'Paid', collectedEtb: 100, requestNumber: t.requestNumber });
    expect(fee.payments).toHaveLength(2);
    expect(await news(s.enrollmentId)).toEqual(['DocumentIssued', 'DocumentIssued', 'TransferApproved', 'TransferCompleted', 'TransferRequested']);
    expect((await prisma.auditLog.findMany({ where: { targetId: t.id }, select: { action: true } })).map((a) => a.action)).toEqual(expect.arrayContaining(['TRANSFER_REQUESTED', 'TRANSFER_FEE_PAID', 'TRANSFER_APPROVED', 'TRANSFER_COMPLETED']));
  }, 90_000);

  it('lets only the right guardian ask, adds the transcript later, and closes an unpaid fee with the request', async () => {
    const s = await newStudent(10);
    const [mother, blocked] = [await guardianOf(s.id), await guardianOf(s.id, false)];
    const stranger = await guardianOf((await newStudent(10)).id);
    for (const who of [blocked, stranger]) await expect(transfers.create({ ...input, studentId: s.id }, who)).rejects.toThrow(/academic access/);
    const t = await transfers.create({ ...input, studentId: s.id, transcript: false }, mother);
    expect(t).toMatchObject({ status: 'REQUESTED', requesterRole: 'Guardian', transcript: null });
    expect(await liveInvoices(t.id)).toHaveLength(0);
    await expect(transfers.cancel(t.id, undefined, stranger)).rejects.toThrow();
    await expect(exit.record(stranger, s.id)).rejects.toThrow();
    await transfers.review(t.id, registrar);
    // Nothing is published yet: no fee for an empty transcript.
    await expect(transfers.addTranscript(t.id, mother)).rejects.toThrow(/nothing to print/);
    expect(await liveInvoices(t.id)).toHaveLength(0);
    await publish(s.enrollmentId, 10, 1, [60, 70]);
    expect(await transfers.addTranscript(t.id, mother)).toMatchObject({ status: 'PAYMENT_PENDING' });
    await expect(transfers.addTranscript(t.id, mother)).rejects.toThrow(/already/);
    expect(await liveInvoices(t.id)).toHaveLength(1);
    await transfers.reject(t.id, 'Please bring the letter first', registrar);
    expect(await liveInvoices(t.id)).toHaveLength(0);
    expect(await prisma.invoice.count({ where: { transferRequestId: t.id, status: 'Cancelled' } })).toBe(1);
    expect(await prisma.documentRequest.count({ where: { transferRequestId: t.id, status: 'Rejected' } })).toBe(1);
    // The student is unchanged and may ask again.
    expect((await prisma.student.findUniqueOrThrow({ where: { id: s.id } })).currentLifecycleStatus).toBe('Active');
    const again = await transfers.create({ ...input, studentId: s.id, transcript: false }, mother);
    expect(await transfers.cancel(again.id, undefined, mother)).toMatchObject({ status: 'CANCELLED' });
    await expect(requests.requestDocument({ studentId: s.id, docType: 'TransferTranscript' } as any, mother)).rejects.toThrow(/transfer request/);
  }, 60_000);

  it('sends an official transcript to the Registrar only after its fee is paid', async () => {
    const s = await newStudent(11);
    const ask = (session: any, studentId?: string) => requests.requestDocument({ docType: 'Transcript', studentId } as any, session);
    const invoicesOf = (documentRequestId: string) => prisma.invoice.findMany({ where: { documentRequestId } });
    // Nothing to print yet: no request and no bill.
    await expect(ask(s.session)).rejects.toMatchObject({ subCode: 'NO_RESULTS_TO_PRINT' });
    expect(await prisma.invoice.count({ where: { studentEnrollmentId: s.enrollmentId } })).toBe(0);
    await publish(s.enrollmentId, 11, 1, [60, 70]);

    // Sent many times at once: one request, one invoice of 100.
    const sent = await Promise.allSettled(Array.from({ length: 5 }, () => ask(s.session)));
    const made = sent.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    expect(made).toHaveLength(1);
    const { id, feeInvoiceId, feeEtb } = made[0]!;
    expect(feeEtb).toBe(100);
    expect((await invoicesOf(id)).map((i) => [i.id, Number(i.totalAmountEtb)])).toEqual([[feeInvoiceId, 100]]);
    // Not a school fee: the balance and the fee lists do not count it, Finance sees it as a document fee.
    expect((await exit.record(s.session)).outstandingEtb).toBe(0);
    expect((await exit.fees({ q: s.code })).items).toMatchObject([{ documentLabel: 'Official transcript', state: 'Unpaid', amountEtb: 100 }]);
    await expect(billing.cancelInvoice(feeInvoiceId!, 'Not needed any more', director.userId)).rejects.toMatchObject({ subCode: 'DOCUMENT_FEE_FIXED' });

    // Every way for the Registrar to go on is closed until it is paid.
    expect(await requests.getDocumentRequest(id, registrar)).toMatchObject({ feeInvoiceId, feePaidAt: null, allowedNextStatuses: ['Rejected'] });
    await expect(requests.transitionDocumentRequest(id, { status: 'Processing' }, registrar)).rejects.toMatchObject({ subCode: 'DOCUMENT_FEE_UNPAID' });
    await expect(docs.start({ studentId: s.id, docType: 'Transcript' }, registrar)).rejects.toMatchObject({ subCode: 'DOCUMENT_FEE_UNPAID' });
    await pay(feeInvoiceId!, 40);
    await expect(requests.transitionDocumentRequest(id, { status: 'Processing' }, registrar)).rejects.toMatchObject({ subCode: 'DOCUMENT_FEE_UNPAID' });
    await pay(feeInvoiceId!, 60);
    expect(await requests.getDocumentRequest(id, s.session)).toMatchObject({ status: 'Submitted', feePaidAt: expect.anything(), allowedNextStatuses: ['Processing', 'Rejected'] });
    await docs.start({ studentId: s.id, docType: 'Transcript' }, registrar);
    const issued: any = await docs.verify(id, { reviewed: true, issue: true }, registrar);
    expect(issued.documentNumber).toMatch(/^MA-TR-/);

    // A correction is free.
    const again = await docs.reissue(issued.documentId, 'A name was misspelled', registrar);
    expect(await invoicesOf(again.requestId!)).toEqual([]);
    expect(await docs.verify(again.requestId!, { reviewed: true, issue: true }, registrar)).toMatchObject({ status: 'Issued' });
  }, 60_000);

  it('records a transcript fee paid with Chapa, closes an unpaid one on rejection, and leaves other requests free', async () => {
    const audit = new AuditLogService(prisma);
    const chapa: any = new ChapaPaymentService(prisma, audit, { status: () => ({ configured: true }) } as any, new PaymentAllocationService(prisma, audit), new ReceiptService(prisma, audit, { emit: async () => undefined, emitTx: async () => undefined, publish: async () => undefined, enqueue: async () => undefined } as any));
    const s = await newStudent(11);
    await publish(s.enrollmentId, 11, 1, [60, 70]);
    const parent = await guardianOf(s.id);
    const ask = (docType: string, session: any) => requests.requestDocument({ docType, studentId: s.id } as any, session);

    // Rejected before payment: the invoice is cancelled, and a new request gets its own.
    const first = await ask('Transcript', parent);
    await requests.transitionDocumentRequest(first.id, { status: 'Rejected', note: 'Asked for by mistake' }, registrar);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: first.feeInvoiceId! } })).status).toBe('Cancelled');
    const second = await ask('Transcript', parent);
    const p = await prisma.payment.create({ data: { payerUserId: parent.userId, studentId: s.id, invoiceId: second.feeInvoiceId!, provider: 'chapa', providerReference: `MF${randomUUID().slice(0, 12)}`, amount: 100, currency: 'ETB', status: 'Verified' } });
    // Interrupted after the receipt: the catch-up job finishes it.
    const complete = chapa.completeOutcomes;
    chapa.completeOutcomes = async () => [];
    await chapa.settle(p.id);
    chapa.completeOutcomes = complete;
    expect((await prisma.documentRequest.findUniqueOrThrow({ where: { id: second.id } })).feePaidAt).toBeNull();
    await chapa.reconcile(p.providerReference, 'sweep');
    expect((await prisma.documentRequest.findUniqueOrThrow({ where: { id: second.id } })).feePaidAt).toBeInstanceOf(Date);
    expect(await prisma.receipt.count({ where: { paymentId: p.id } })).toBe(1);

    expect(await ask('Recommendation', parent)).toMatchObject({ feeInvoiceId: null, feeEtb: null });
    const other = await newStudent(11);
    expect(await requests.requestDocument({ docType: 'Transcript', studentId: other.id } as any, registrar)).toMatchObject({ feeInvoiceId: null });
  }, 60_000);

  it('graduates by the Registrar with the given date, and by the Director when school policy asks for it', async () => {
    const make = async () => {
      const s = await newStudent(12);
      await publish(s.enrollmentId, 12, 1, [70, 80]);
      const d = await prisma.annualAcademicDecision.create({ data: { studentEnrollmentId: s.enrollmentId, studentId: s.id, academicYearId: year.id, gradeId: grade[12]!, decisionOutcome: 'Pending', status: 'Pending' } });
      return { ...s, decisionId: d.id };
    };
    const s = await make();
    const states = async (code: string) => (await Promise.all(['eligible', 'not_ready', 'waiting', 'graduated'].map(async (state) => ((await exit.graduation({ state, q: code })).total ? state : null)))).filter(Boolean);
    expect(await states(s.code)).toEqual(['not_ready']);
    await publish(s.enrollmentId, 12, 2, [90, 80]);
    await prisma.annualAcademicDecision.update({ where: { id: s.decisionId }, data: { decisionOutcome: 'Pass', status: 'Passed' } });
    expect(await states(s.code)).toEqual(['eligible']);
    expect((await cases.graduationCheck(s.decisionId)).issues).toEqual([]);

    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await expect(cases.openGraduations({ decisionIds: [s.decisionId], graduationDate: tomorrow, finalize: true }, registrar)).rejects.toThrow(/today or earlier/);
    const twice = await Promise.all([1, 2].map(() => cases.openGraduations({ decisionIds: [s.decisionId], graduationDate: '2021-07-05', finalize: true }, registrar)));
    expect(twice.map((r) => r.succeeded).sort()).toEqual([0, 1]);
    expect(await states(s.code)).toEqual(['graduated']);
    const [row] = (await exit.graduation({ state: 'graduated', q: s.code })).items as any[];
    expect(row.approvedByName).toBeTruthy();
    expect(new Date(row.graduatedAt).toISOString().slice(0, 10)).toBe('2021-07-05');
    expect(await exit.record(s.session)).toMatchObject({ status: 'Graduated', lastGrade: 'Grade 12', left: true });
    await expect(transfers.create(input, s.session)).rejects.toThrow(/already left/);
    const cert: any = await docs.verify((await docs.start({ studentId: s.id, docType: 'GraduationCertificate' }, registrar)).requestId, { reviewed: true, issue: true }, registrar);
    const doc = await docs.getIssued(cert.documentId, s.session);
    expect(doc.content.graduatedAt!.slice(0, 10)).toBe('2021-07-05');
    if (process.env.MAFED_DOC_DUMP) (await import('node:fs')).writeFileSync(`${process.env.MAFED_DOC_DUMP}/certificate2.json`, JSON.stringify(doc));
    expect(await news(s.enrollmentId)).toEqual(['DocumentIssued', 'GraduationApproved']);

    await expect(exit.saveSettings({ directorApproval: 'Required' }, registrar)).rejects.toThrow(/Super Admin/);
    await exit.saveSettings({ directorApproval: 'Required' }, { ...director, actorCode: 'ACT-01' });
    try {
      const other = await make();
      await publish(other.enrollmentId, 12, 2, [90, 80]);
      await prisma.annualAcademicDecision.update({ where: { id: other.decisionId }, data: { decisionOutcome: 'Pass', status: 'Passed' } });
      expect((await cases.openGraduations({ decisionIds: [other.decisionId], finalize: true }, registrar)).results[0]!.outcome).toBe('SentForApproval');
      expect(await states(other.code)).toEqual(['waiting']);
      const c = await prisma.studentStatusCase.findFirstOrThrow({ where: { studentId: other.id } });
      await expect(cases.decide(c.id, 'Approved', undefined, registrar)).rejects.toThrow(/Director/);
      await cases.decide(c.id, 'Approved', undefined, director);
      expect(await states(other.code)).toEqual(['graduated']);
    } finally {
      await exit.saveSettings({ directorApproval: 'Optional' }, { ...director, actorCode: 'ACT-01' });
    }
    const summary = await exit.summary();
    expect(summary.former.Graduated).toBeGreaterThanOrEqual(2);
    expect(summary.byYear.length).toBeGreaterThan(0);
    expect(summary.fees.collectedEtb).toBeGreaterThanOrEqual(100);
  }, 90_000);
});
