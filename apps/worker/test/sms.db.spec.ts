import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkerPrisma } from '../src/db/prisma.js';
import { QueueService } from '../src/queue/queue.service.js';
import { OutboxPollerWorker } from '../src/workers/outbox-poller.worker.js';
import { SmsSenderWorker, sendViaGateway } from '../src/workers/sms-sender.worker.js';
import { SMS_SWITCH_KEY, isPlaceholderPhone, smsConfigProblems } from '../src/workers/sms-outbox.js';

/** SMS on a real database with a fake provider on this computer. Runs only with MAFED_TEST_DATABASE_URL. */
const TEST_URL = process.env.MAFED_TEST_DATABASE_URL;
const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10); // Addis Ababa
let n = 10_000_000 + Math.floor(Math.random() * 80_000_000);
const newPhone = () => `+2519${n++}`;

describe('SMS settings and numbers', () => {
  const ok = { SMS_GATEWAY_URL: 'https://sms.example.test/send', SMS_API_KEY: 'k', SMS_SENDER_ID: 'MAFED' } as any;
  it('names every missing setting and refuses an address that is not encrypted', () => {
    expect(smsConfigProblems(ok)).toEqual([]);
    expect(smsConfigProblems({ SMS_API_KEY: 'k' } as any)).toHaveLength(2);
    expect(smsConfigProblems({ ...ok, SMS_GATEWAY_URL: 'http://sms.example.test' })).toHaveLength(1);
    expect(smsConfigProblems({ ...ok, SMS_GATEWAY_URL: 'not an address' })).toHaveLength(1);
    expect(smsConfigProblems({ ...ok, SMS_PROVIDER: 'twilio' })).toHaveLength(1);
  });
  it('knows placeholder numbers', () => {
    for (const p of ['+251900000000', '+251911111111', '+251911000000']) expect(isPlaceholderPhone(p)).toBe(true);
    expect(isPlaceholderPhone('+251911223344')).toBe(false);
  });
});

describe.skipIf(!TEST_URL)('SMS from event to provider', () => {
  let db: any;
  let server: Server;
  let respond: (res: any) => void;
  const received: any[] = [];
  const okAnswer = (res: any) => res.writeHead(200, { 'content-type': 'application/json' }).end('{"messageId":"prov-1"}');
  /** An email sender whose result the test chooses. */
  const email = { ok: true, sent: 0, last: null as any };
  const dispatcher = {
    dispatch: async (dto: any) => {
      email.sent += 1;
      email.last = dto;
      return { notificationId: 'n', emailSent: email.ok, inAppCreated: false, status: email.ok ? 'DELIVERED' : 'FAILED', emailDetail: 'x' };
    },
  };
  const poller = () => new OutboxPollerWorker(new QueueService(), db, dispatcher as any);
  const process1 = (id: string) => poller().processSingleEvent(id);
  const setSwitch = (enabled: boolean) =>
    db.systemConfig.upsert({ where: { key: SMS_SWITCH_KEY }, create: { key: SMS_SWITCH_KEY, category: 'Sms', valueJson: { enabled } }, update: { valueJson: { enabled } } });
  const messages = (phone: string) => db.smsMessage.findMany({ where: { phone } });

  let actor: string;
  const person = (firstName: string, phone: string, account = false) =>
    db.person.create({
      data: {
        firstName, middleName: 'T', lastName: 'Sms', gender: 'Female', dateOfBirth: new Date('1980-01-01'), primaryPhone: phone,
        ...(account ? { userAccount: { create: { username: `sms-${randomUUID()}`, email: `${randomUUID()}@example.test`, passwordHash: 'x', status: 'Active' } } } : {}),
      },
      include: { userAccount: true },
    });
  /** A student with one guardian. */
  const family = async (o: { channel?: string; finance?: boolean; notify?: boolean; studentPhone?: string; phone?: string } = {}) => {
    const phone = o.phone ?? newPhone();
    const sp = await person('Hana', o.studentPhone ?? newPhone());
    const student = await db.student.create({ data: { personId: sp.id, studentCode: `S/${randomUUID().slice(0, 10)}`, enrolledByUserId: actor, currentLifecycleStatus: 'Active' } });
    const gp = await person('Almaz', phone, true);
    const guardian = await db.guardian.create({ data: { personId: gp.id, preferredChannel: o.channel ?? 'SMS' } });
    await db.parentStudentLink.create({
      data: { guardianId: guardian.id, studentId: student.id, relationshipType: 'Mother', verificationStatus: 'Verified', isActive: true, academicAccess: true, financialAccess: o.finance ?? true, notificationAccess: o.notify ?? true },
    });
    return { phone, studentId: student.id, userId: gp.userAccount.id, studentPhone: sp.primaryPhone };
  };
  const event = (eventType: string, aggregateType: string, aggregateId: string, payload: any) =>
    db.outboxEvent.create({ data: { eventType, aggregateType, aggregateId, payload, status: 'Published' } }).then((e: any) => e.id as string);
  const receipt = async (studentId: string, status = 'Receipted') => {
    const p = await db.payment.create({ data: { studentId, provider: 'cash', amount: 500, status } });
    return event('payment.receipt_minted', 'Payment', p.id, { paymentId: p.id, receiptNumber: 'RCT-1', amountEtb: 500, recipientEmail: 'a@example.test' });
  };
  const absence = async (studentId: string, date = today, periodNo = 1, status = 'AbsentUnexcused') => {
    const e =
      (await db.studentEnrollment.findFirst({ where: { studentId } })) ??
      (await db.studentEnrollment.create({ data: { studentId, academicYearId: year, gradeId: grade, status: 'Active', enrolledAt: new Date() } }));
    await db.attendanceRecord.create({ data: { studentEnrollmentId: e.id, sectionId: randomUUID(), attendanceDate: new Date(`${date}T00:00:00Z`), periodNo, status, recordedByUserId: actor } });
    return event('announcement.published', 'AttendanceRecord', randomUUID(), { alertType: 'STUDENT_ABSENCE', attendanceDate: date, periodNo, studentEnrollmentIds: [e.id] });
  };
  const setRoll = (studentId: string, status: string) => db.attendanceRecord.updateMany({ where: { studentEnrollment: { studentId } }, data: { status } });
  /** As if the 30 minutes were over. */
  const waitOver = (phone: string) => db.smsMessage.updateMany({ where: { phone, status: 'Pending' }, data: { nextAttemptAt: new Date(0) } });
  let year: string;
  let grade: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push({ ...JSON.parse(body), auth: req.headers.authorization });
        respond(res);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    vi.stubEnv('DATABASE_URL', TEST_URL!);
    vi.stubEnv('SMS_GATEWAY_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}/send`);
    vi.stubEnv('SMS_API_KEY', 'test-key');
    vi.stubEnv('SMS_SENDER_ID', 'MAFED');
    vi.stubEnv('SMS_PROVIDER', '');
    db = await createWorkerPrisma();
    actor = (await person('Staff', newPhone(), true)).userAccount.id;
    const tag = randomUUID().slice(0, 6);
    year = (await db.academicYear.create({ data: { code: `S${tag}`, name: `S${tag}`, startDate: new Date('2071-09-01'), endDate: new Date('2072-07-01') } })).id;
    grade = (await db.grade.findFirst())?.id ?? (await db.grade.create({ data: { name: 'Grade 10', gradeNumber: 10 } })).id;
  });
  afterAll(async () => {
    await setSwitch(false);
    await db.$disconnect();
    server.close();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    // Rows of earlier tests must not be sent by this one.
    await db.smsMessage.updateMany({ where: { status: 'Pending' }, data: { status: 'Expired' } });
    received.length = 0;
    respond = okAnswer;
    email.ok = true;
    email.sent = 0;
    await setSwitch(true);
  });

  it('sends one receipt SMS and records what the provider said, not "delivered"', async () => {
    const f = await family();
    await process1(await receipt(f.studentId));
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ to: f.phone, sender: 'MAFED', auth: 'Bearer test-key' });
    expect(received[0].text).toContain('RCT-1');
    expect((await messages(f.phone))[0]).toMatchObject({ status: 'Accepted', providerMessageId: 'prov-1', attempts: 1, deliveredAt: null });
    // The student has a phone too, but only guardians are texted.
    expect(await messages(f.studentPhone)).toHaveLength(0);
  });

  it('is not hidden by an email that was already sent', async () => {
    const f = await family();
    const id = await receipt(f.studentId);
    await db.auditLog.create({ data: { eventCategory: 'Email', action: 'EMAIL_SENT', targetEntity: 'EmailDelivery', targetId: 'fin_rct_RCT-1_a@example.test' } });
    await process1(id);
    expect(email.sent).toBe(0);
    expect(await messages(f.phone)).toHaveLength(1);
  });

  it('stays one SMS when the email fails and the event is processed again', async () => {
    const f = await family();
    const p = await db.payment.create({ data: { studentId: f.studentId, provider: 'cash', amount: 500, status: 'Receipted' } });
    const id = await event('payment.receipt_minted', 'Payment', p.id, { paymentId: p.id, receiptNumber: `R-${p.id}`, recipientEmail: 'b@example.test' });
    email.ok = false;
    for (let i = 0; i < 3; i++) {
      await expect(process1(id)).rejects.toThrow();
      await new SmsSenderWorker(db).sendDue();
    }
    expect(received).toHaveLength(1);
  });

  it('never sends the same message from two workers', async () => {
    const f = await family();
    await process1(await receipt(f.studentId));
    await Promise.all([1, 2, 3, 4].map(() => new SmsSenderWorker(db).sendDue()));
    expect(received).toHaveLength(1);
  });

  it('sends one absence SMS a day, however many periods are saved, and none for an earlier day', async () => {
    const f = await family();
    await Promise.all([await absence(f.studentId, today, 1), await absence(f.studentId, today, 1), await absence(f.studentId, today, 2)].map(process1));
    await process1(await absence(f.studentId, '2026-01-05'));
    // It waits 30 minutes first.
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(0);
    const [waiting] = await messages(f.phone);
    expect(Math.round((waiting.nextAttemptAt.getTime() - Date.now()) / 60_000)).toBe(30);
    await waitOver(f.phone);
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(1);
    expect(received[0].text).toContain(today);
  });

  it('sends nothing for an excused absence', async () => {
    const f = await family();
    await process1(await absence(f.studentId, today, 1, 'AbsentExcused'));
    expect(await messages(f.phone)).toHaveLength(0);
  });

  it('does not send an absence that was corrected in time, and sends it if the student is marked absent again', async () => {
    const f = await family();
    await process1(await absence(f.studentId));
    await setRoll(f.studentId, 'Present');
    await waitOver(f.phone);
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(0);
    expect((await messages(f.phone))[0]).toMatchObject({ status: 'Expired', lastError: 'NO_LONGER_APPLIES', attempts: 0 });

    await process1(await absence(f.studentId, today, 2));
    expect((await messages(f.phone))[0].nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 25 * 60_000);
    await waitOver(f.phone);
    await new SmsSenderWorker(db).sendDue();
    await process1(await absence(f.studentId, today, 3));
    await waitOver(f.phone);
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(1);
    expect(await messages(f.phone)).toHaveLength(1);
  });

  it('checks again before sending: refund, changed choice, removed link and new number', async () => {
    const changed = async (change: (f: { phone: string; studentId: string; userId: string }) => Promise<unknown>) => {
      const f = await family();
      await process1(await receipt(f.studentId));
      await change(f);
      await new SmsSenderWorker(db).sendDue();
      expect((await messages(f.phone))[0]).toMatchObject({ status: 'Expired', lastError: 'NO_LONGER_APPLIES' });
    };
    await changed((f) => db.payment.updateMany({ where: { studentId: f.studentId }, data: { status: 'Refunded' } }));
    await changed((f) => db.notificationPreference.create({ data: { userId: f.userId, category: 'Finance', sms: false } }));
    await changed((f) => db.parentStudentLink.updateMany({ where: { studentId: f.studentId }, data: { isActive: false } }));
    await changed((f) => db.person.updateMany({ where: { primaryPhone: f.phone }, data: { primaryPhone: newPhone() } }));
    expect(received).toHaveLength(0);
  });

  it('sends the email once when the SMS cannot be stored, and tries only the SMS again', async () => {
    const f = await family();
    const p = await db.payment.create({ data: { studentId: f.studentId, provider: 'cash', amount: 500, status: 'Receipted' } });
    const id = await event('payment.receipt_minted', 'Payment', p.id, { paymentId: p.id, receiptNumber: `R-${p.id}`, recipientEmail: 'c@example.test' });
    const broken = new Proxy(db, {
      get: (t, k) => (k === 'smsMessage' ? { updateMany: async () => ({ count: 0 }), createMany: async () => { throw new Error('down'); } } : t[k]),
    });
    const run = (client: any) => new OutboxPollerWorker(new QueueService(), client, dispatcher as any).processSingleEvent(id);
    await expect(run(broken)).rejects.toThrow(/SMS not stored/);
    expect(email.sent).toBe(1);
    expect(await messages(f.phone)).toHaveLength(0);
    await run(db);
    expect(email.sent).toBe(1);
    expect(await messages(f.phone)).toHaveLength(1);
  });

  it('keeps the SMS-only retry through the normal polling', async () => {
    // Events that earlier tests left unfinished must not be picked up here.
    await db.outboxEvent.updateMany({ where: { status: { in: ['Pending', 'Failed'] } }, data: { status: 'Published' } });
    const f = await family();
    const p = await db.payment.create({ data: { studentId: f.studentId, provider: 'cash', amount: 500, status: 'Receipted' } });
    const e = await db.outboxEvent.create({ data: { eventType: 'payment.receipt_minted', aggregateType: 'Payment', aggregateId: p.id, payload: { paymentId: p.id, receiptNumber: `R-${p.id}`, recipientEmail: 'd@example.test' }, status: 'Pending' } });
    const broken = new Proxy(db, {
      get: (t, k) => (k === 'smsMessage' ? { updateMany: async () => ({ count: 0 }), createMany: async () => { throw new Error('down'); } } : t[k]),
    });
    await new OutboxPollerWorker(new QueueService(), broken, dispatcher as any).pollAndProcess();
    expect(await db.outboxEvent.findUnique({ where: { id: e.id } })).toMatchObject({ status: 'Failed', payload: { smsOnly: true } });
    await db.outboxEvent.update({ where: { id: e.id }, data: { availableAt: new Date(0) } });
    await poller().pollAndProcess();
    expect(await db.outboxEvent.findUnique({ where: { id: e.id } })).toMatchObject({ status: 'Published' });
    expect(email.sent).toBe(1);
    expect(await messages(f.phone)).toHaveLength(1);
  });

  it('tells the family about a payment recorded by hand, but not a guardian without access to the fees', async () => {
    const f = await family();
    const other = await family({ finance: false });
    const manual = async (studentId: string, extra = {}) => {
      const p = await db.payment.create({ data: { studentId, provider: 'bank', amount: 500, status: 'Receipted' } });
      return event('payment.allocated_and_receipted', 'Payment', p.id, { paymentId: p.id, receiptNumber: `R-${p.id}`, amountEtb: 500, ...extra });
    };
    await process1(await manual(f.studentId));
    expect(email.sent).toBe(1);
    expect(await messages(f.phone)).toHaveLength(1);
    await process1(await manual(other.studentId));
    expect(email.sent).toBe(1);
    expect(await messages(other.phone)).toHaveLength(0);
    // Admission: the API sends the email itself.
    await process1(await manual(f.studentId, { smsOnly: true }));
    expect(email.sent).toBe(1);
    expect(await messages(f.phone)).toHaveLength(2);
  });

  it('sends one SMS when the student and the guardian share a number', async () => {
    const phone = newPhone();
    const f = await family({ phone, studentPhone: phone });
    await process1(await receipt(f.studentId));
    expect(await messages(phone)).toHaveLength(1);
  });

  it('respects the switch, the choice, the permissions and unusable numbers', async () => {
    const none = async (f: { phone: string; studentId: string }) => {
      const before = (await messages(f.phone)).length;
      await process1(await receipt(f.studentId));
      expect(await messages(f.phone)).toHaveLength(before);
    };
    await none(await family({ channel: 'EMAIL' }));
    await none(await family({ finance: false }));
    await none(await family({ notify: false }));
    await none(await family({ phone: '+251900000000' }));
    const out = await family();
    await db.notificationPreference.create({ data: { userId: out.userId, category: 'Finance', sms: false } });
    await none(out);
    await setSwitch(false);
    await none(await family());

    // A guardian who prefers email but switched SMS on gets it.
    await setSwitch(true);
    const chosen = await family({ channel: 'EMAIL' });
    await db.notificationPreference.create({ data: { userId: chosen.userId, category: 'Finance', sms: true } });
    await process1(await receipt(chosen.studentId));
    expect(await messages(chosen.phone)).toHaveLength(1);
  });

  it('sends nothing for a payment the school does not have', async () => {
    const f = await family();
    for (const status of ['Initiated', 'Pending', 'Failed', 'Duplicate', 'Reversed', 'Refunded']) await process1(await receipt(f.studentId, status));
    expect(await messages(f.phone)).toHaveLength(0);
  });

  it('tells an applicant about each admission step once, and never something that is no longer true', async () => {
    const phone = newPhone();
    const p = await person('Applicant', phone);
    const campaign = await db.admissionCampaign.create({ data: { academicYearId: year, name: `C${randomUUID().slice(0, 6)}`, opensAt: new Date(), closesAt: new Date('2072-01-01') } });
    const app = await db.application.create({
      data: { applicationNumber: `APP-${randomUUID().slice(0, 8)}`, campaignId: campaign.id, applicantPersonId: p.id, submittedByUserId: actor, pathway: 'New', targetGradeId: grade, status: 'Submitted', applicantPhone: phone, applicantEmail: 'x@example.test' },
    });
    const step = async (admissionNews: string, status: string, round = 'r1') => {
      await db.application.update({ where: { id: app.id }, data: { status } });
      return event(admissionNews === 'Submitted' ? 'application.submitted' : 'offer.extended', 'Application', app.id, { applicationId: app.id, admissionNews, round, smsOnly: true });
    };
    const send = async (id: string) => {
      received.length = 0;
      await process1(id);
      await new SmsSenderWorker(db).sendDue();
      return received.map((m) => m.text as string);
    };
    expect((await send(await step('Submitted', 'Submitted')))[0]).toContain(`${app.applicationNumber} has been received`);
    expect((await send(await step('NeedsCorrection', 'NeedsCorrection')))[0]).toContain('needs a correction');
    expect(await send(await step('NeedsCorrection', 'NeedsCorrection'))).toHaveLength(0); // saved twice
    expect(await send(await step('NeedsCorrection', 'NeedsCorrection', 'r2'))).toHaveLength(1); // after a resubmission
    expect((await send(await step('WaitingList', 'WaitingList', 'r2')))[0]).toContain('not an admission');
    expect((await send(await step('Approved', 'PaymentVerified', 'r2')))[0]).toContain('Enrollment is not complete');
    // The status says something else by now: no false approval.
    expect(await send(await step('Approved', 'Rejected', 'r3'))).toHaveLength(0);
    // Changed after it was queued, before it was sent.
    received.length = 0;
    await process1(await step('Approved', 'ApprovedByAdmissions', 'r4'));
    await db.application.update({ where: { id: app.id }, data: { status: 'NeedsCorrection' } });
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(0);
    // The API sends these emails, so the worker sends none.
    expect(email.sent).toBe(0);
    for (const m of await messages(phone)) expect(m.body.length).toBeLessThanOrEqual(160);
  });

  it('reminds guardians who may see the fees, once, and not after the fee is paid', async () => {
    const [f, noFees, byEmail] = [await family(), await family({ finance: false }), await family({ channel: 'Email' })];
    const version = await db.feeVersion.create({
      data: { academicYearId: year, versionNo: 1 + Math.floor(Math.random() * 1e6), name: 'Reminders', effectiveFrom: new Date('2071-09-01'), proposedByUserId: actor },
    });
    const remind = async (studentId: string) => {
      const e = await db.studentEnrollment.create({ data: { studentId, academicYearId: year, gradeId: grade, status: 'Active', enrolledAt: new Date() } });
      const inv = await db.invoice.create({
        data: {
          invoiceNumber: `W-${randomUUID().slice(0, 20)}`, feeVersionId: version.id, studentEnrollmentId: e.id, totalAmountEtb: 1500,
          monthlyObligations: { create: [{ periodNo: 1, periodLabel: 'A', dueDate: new Date('2026-01-05'), amountDue: 1000, amountAllocated: 250, status: 'PartiallyPaid' }, { periodNo: 2, periodLabel: 'B', dueDate: new Date('2099-01-05'), amountDue: 500 }] },
        },
        include: { monthlyObligations: { orderBy: { periodNo: 'asc' } } },
      });
      const ids = inv.monthlyObligations.map((o: any) => o.id);
      return { ids, eventId: await event('fee.reminder_due', 'StudentEnrollment', e.id, { obligationIds: ids }) };
    };
    const one = await remind(f.studentId);
    await process1(one.eventId);
    expect(email.last.message).toContain('ETB 1,250.00 in school fees for Hana Sms is not paid yet. The first payment was due on 2026-01-05');
    await process1(one.eventId); // the same event again
    await new SmsSenderWorker(db).sendDue();
    expect(received.map((m) => m.text)).toEqual([expect.stringContaining('School fees for Hana Sms are not paid yet. The payment was due on 2026-01-05')]);
    expect(await messages(f.phone)).toHaveLength(1);

    for (const other of [noFees, byEmail]) {
      await process1((await remind(other.studentId)).eventId);
      expect(await messages(other.phone)).toHaveLength(0);
    }

    // Paid after the SMS was queued, and paid before the event was read.
    const g = await family();
    const two = await remind(g.studentId);
    await process1(two.eventId);
    await db.monthlyObligation.updateMany({ where: { id: { in: two.ids } }, data: { status: 'Paid' } });
    received.length = 0;
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(0);
    expect((await messages(g.phone))[0].status).toBe('Expired');
    const emails = email.sent;
    await process1(two.eventId);
    expect(email.sent).toBe(emails);
  });

  it('stops at once when switched off, with messages waiting', async () => {
    const f = await family();
    await process1(await receipt(f.studentId));
    await setSwitch(false);
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(0);
  });

  it('retries only what certainly did not go out', async () => {
    const outcome = async (answer: (res: any) => void) => {
      respond = answer;
      const f = await family();
      await process1(await receipt(f.studentId));
      await new SmsSenderWorker(db).sendDue();
      const [m] = await messages(f.phone);
      return m;
    };
    const busy = await outcome((res) => res.writeHead(429).end());
    expect(busy).toMatchObject({ status: 'Pending', attempts: 1, lastError: 'HTTP_429' });
    expect(busy.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000);
    expect(await outcome((res) => res.writeHead(400).end('bad +251911223344'))).toMatchObject({ status: 'Failed', lastError: 'HTTP_400' });
    expect(await outcome((res) => res.writeHead(504).end())).toMatchObject({ status: 'Unknown' });
    expect(await outcome((res) => res.destroy())).toMatchObject({ status: 'Unknown' });
    // The key is never carried to another address.
    received.length = 0;
    expect(await outcome((res) => res.writeHead(302, { location: 'http://127.0.0.1:1/other' }).end())).toMatchObject({ status: 'Failed' });
    expect(received).toHaveLength(1);
  });

  it('gives up after four attempts, and leaves an interrupted send alone', async () => {
    const f = await family();
    await process1(await receipt(f.studentId));
    respond = (res) => res.writeHead(503).end();
    for (let i = 0; i < 5; i++) {
      await db.smsMessage.updateMany({ where: { phone: f.phone }, data: { nextAttemptAt: new Date(0) } });
      await new SmsSenderWorker(db).sendDue();
    }
    expect(received).toHaveLength(4);
    expect((await messages(f.phone))[0]).toMatchObject({ status: 'Failed', attempts: 4 });

    const g = await family();
    await process1(await receipt(g.studentId));
    await db.smsMessage.updateMany({ where: { phone: g.phone }, data: { status: 'Sending', claimedAt: new Date(Date.now() - 600_000) } });
    received.length = 0;
    await new SmsSenderWorker(db).sendDue();
    expect(received).toHaveLength(0);
    expect((await messages(g.phone))[0].status).toBe('Unknown');
  });

  it('treats a silent provider as uncertain and an unreachable one as not sent', async () => {
    respond = () => undefined;
    expect(await sendViaGateway({ phone: newPhone(), body: 'x' }, 200)).toMatchObject({ kind: 'unknown' });
    const closed = createServer();
    await new Promise<void>((r) => closed.listen(0, '127.0.0.1', r));
    const { port } = closed.address() as AddressInfo;
    await new Promise((r) => closed.close(r));
    vi.stubEnv('SMS_GATEWAY_URL', `http://127.0.0.1:${port}/`);
    expect((await sendViaGateway({ phone: newPhone(), body: 'x' })).kind).toBe('retry');
  });
});
