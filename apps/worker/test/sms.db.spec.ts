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

describe.skipIf(!TEST_URL)('Account SMS', () => {
  let db: any;
  const env = { ...process.env };
  const setUp = async (code: { consumedAt?: Date; phoneNow?: string } = {}) => {
    const phone = newPhone();
    const p = await db.person.create({
      data: {
        firstName: 'Code', middleName: 'T', lastName: 'Sms', gender: 'Female', dateOfBirth: new Date('1980-01-01'), primaryPhone: code.phoneNow ?? phone,
        userAccount: { create: { username: `code-${randomUUID()}`, email: `${randomUUID()}@example.test`, passwordHash: 'x', status: 'Active' } },
      },
      include: { userAccount: true },
    });
    const expiresAt = new Date(Date.now() + 600_000);
    const token = await db.activationToken.create({
      data: { userId: p.userAccount.id, purpose: 'SmsCode', channel: 'SMS', tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'), expiresAt, consumedAt: code.consumedAt },
    });
    return db.smsMessage.create({
      data: { dedupeKey: `account-code:${token.id}`, category: 'Account', template: 'ACCOUNT_CODE', recipientUserId: p.userAccount.id, phone, body: 'Your code is 123456.', nextAttemptAt: new Date(0), expiresAt },
    });
  };
  const row = (id: string) => db.smsMessage.findUnique({ where: { id } });

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_URL;
    Object.assign(process.env, { SMS_PROVIDER: 'http', SMS_GATEWAY_URL: 'http://127.0.0.1:9/none', SMS_API_KEY: 'k', SMS_SENDER_ID: 'MAFED' });
    db = await createWorkerPrisma();
    await db.systemConfig.upsert({ where: { key: SMS_SWITCH_KEY }, create: { key: SMS_SWITCH_KEY, category: 'Sms', valueJson: { enabled: true } }, update: { valueJson: { enabled: true } } });
  });
  afterAll(async () => {
    await db.systemConfig.deleteMany({ where: { key: SMS_SWITCH_KEY } });
    await db.$disconnect?.();
    process.env = env;
  });

  it('sends a code without asking for SMS choices, then wipes the text', async () => {
    const m = await setUp();
    const bodies: string[] = [];
    await new SmsSenderWorker(db, async (x) => (bodies.push(x.body), { kind: 'accepted', providerMessageId: null })).sendDue();
    expect(bodies).toContain('Your code is 123456.');
    expect(await row(m.id)).toMatchObject({ status: 'Accepted', body: '(hidden)' });
  });
  it('keeps the text while it will try again, and wipes it after a refusal', async () => {
    const [again, refused] = [await setUp(), await setUp()];
    await new SmsSenderWorker(db, async (x) => (x.phone === again.phone ? { kind: 'retry', error: 'E' } : { kind: 'failed', error: 'E' })).sendDue();
    expect(await row(again.id)).toMatchObject({ status: 'Pending', body: 'Your code is 123456.' });
    expect(await row(refused.id)).toMatchObject({ status: 'Failed', body: '(hidden)' });
  });
  it('does not send a used code, or one to a number that has changed', async () => {
    const stopped = [await setUp({ consumedAt: new Date() }), await setUp({ phoneNow: newPhone() })];
    await new SmsSenderWorker(db, async () => ({ kind: 'accepted', providerMessageId: null })).sendDue();
    for (const m of stopped) expect(await row(m.id)).toMatchObject({ status: 'Expired', lastError: 'NO_LONGER_APPLIES' });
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

  describe('news about a student', () => {
    const enroll = (studentId: string, data: any = {}) =>
      db.studentEnrollment.create({ data: { studentId, academicYearId: year, gradeId: grade, status: 'Active', enrolledAt: new Date(), ...data } });
    const news = (enrollmentId: string, payload: any) => event('student.news', 'StudentEnrollment', enrollmentId, payload);
    const link = (studentId: string, data: any) => db.parentStudentLink.updateMany({ where: { studentId }, data });
    const send = async (id: string) => {
      received.length = 0;
      await process1(id);
      await new SmsSenderWorker(db).sendDue();
      return received.map((m) => ({ to: m.to, text: m.text as string }));
    };
    const promoted = { news: 'Promoted', gradeName: 'Grade 10', yearName: '2071/2072' };

    it('tells the right guardian about a promotion once, by SMS and email', async () => {
      const [f, other] = [await family(), await family()];
      const [e] = [await enroll(f.studentId), await enroll(other.studentId)];
      const id = await news(e.id, promoted);
      expect(await send(id)).toEqual([{ to: f.phone, text: 'Mafed Academy: Hana Sms is promoted to Grade 10 for 2071/2072.' }]);
      expect(email.last).toMatchObject({ category: 'Academic', recipientUserId: f.userId, title: 'Promoted to the Next Grade' });
      expect(email.last.dedupeKey.length).toBeLessThanOrEqual(80);
      expect(await send(id)).toHaveLength(0);
      expect(await messages(other.phone)).toHaveLength(0);
      expect(await messages(f.studentPhone)).toHaveLength(0);
    });

    it('sends no SMS without permission, choice or a link, and none for something that is no longer true', async () => {
      const cases: Array<(f: any) => Promise<unknown>> = [
        (f) => link(f.studentId, { academicAccess: false }),
        (f) => link(f.studentId, { notificationAccess: false }),
        (f) => link(f.studentId, { isActive: false }),
        (f) => link(f.studentId, { verificationStatus: 'Pending', academicAccess: false, financialAccess: false, notificationAccess: false }),
        (f) => db.notificationPreference.create({ data: { userId: f.userId, category: 'Academic', sms: false } }),
        (f) => db.studentEnrollment.updateMany({ where: { studentId: f.studentId }, data: { status: 'Withdrawn' } }),
      ];
      for (const change of cases) {
        const f = await family();
        const e = await enroll(f.studentId);
        await change(f);
        await process1(await news(e.id, promoted));
        expect(await messages(f.phone)).toHaveLength(0);
        // The same change after the SMS was queued stops it too.
        const g = await family();
        const e2 = await enroll(g.studentId);
        await process1(await news(e2.id, promoted));
        expect(await messages(g.phone)).toHaveLength(1);
        await change(g);
        received.length = 0;
        await new SmsSenderWorker(db).sendDue();
        expect(received).toHaveLength(0);
      }
    });

    it('sends only the SMS when the API emails, and tells an applicant on the application number', async () => {
      const f = await family({ channel: 'Email' });
      const e = await enroll(f.studentId);
      const phone = newPhone();
      const p = await person('Applicant', phone);
      const campaign = await db.admissionCampaign.create({ data: { academicYearId: year, name: `N${randomUUID().slice(0, 6)}`, opensAt: new Date(), closesAt: new Date('2072-01-01') } });
      const app = await db.application.create({
        data: { applicationNumber: `APP-${randomUUID().slice(0, 8)}`, campaignId: campaign.id, applicantPersonId: p.id, submittedByUserId: actor, pathway: 'New', targetGradeId: grade, status: 'Enrolled', applicantPhone: phone, applicantEmail: 'x@example.test' },
      });
      const sent = await send(await news(e.id, { news: 'Registered', gradeName: 'Grade 10', yearName: '2071/2072', applicationId: app.id, smsOnly: true }));
      expect(sent).toEqual([{ to: phone, text: 'Mafed Academy: Hana Sms is registered in Grade 10 for 2071/2072.' }]);
      expect(email.sent).toBe(0);
    });

    it('emails a new section without an SMS, and repeating and supplementary news within 160 characters', async () => {
      const f = await family();
      const section = await db.section.create({ data: { academicYearId: year, gradeId: grade, name: `A${randomUUID().slice(0, 5)}`, capacity: 40 } });
      const e = await enroll(f.studentId, { sectionId: section.id });
      expect(await send(await news(e.id, { news: 'SectionAssigned', sectionId: section.id, sectionName: 'Section A' }))).toHaveLength(0);
      expect(email.last.message).toContain('is now in section A.');
      const before = email.sent;
      await process1(await news(e.id, { news: 'SectionAssigned', sectionId: randomUUID(), sectionName: 'B' })); // moved again since
      expect(email.sent).toBe(before);

      expect((await send(await news(e.id, { news: 'Repeating', gradeName: 'Grade 10', yearName: '2071/2072' })))[0]!.text).toContain('will repeat Grade 10');
      const subject = await db.subject.findFirst({ select: { id: true, departmentId: true } }) ?? (await db.subject.create({
        data: { code: `X${randomUUID().slice(0, 6)}`, name: 'Mathematics', department: { create: { code: `D${randomUUID().slice(0, 6)}`, name: `D ${randomUUID().slice(0, 6)}` } } },
      }));
      const decision = await db.annualAcademicDecision.create({ data: { studentEnrollmentId: e.id, studentId: f.studentId, academicYearId: year, gradeId: grade, decisionOutcome: 'Fail', status: 'SupplementaryEligible' } });
      const record = await db.supplementaryExamRecord.create({
        data: { annualDecisionId: decision.id, studentEnrollmentId: e.id, studentId: f.studentId, academicYearId: year, gradeId: grade, subjectId: subject.id, status: 'Scheduled', originalAnnualAverage: 40, authorizedByUserId: actor },
      });
      const exam = { news: 'SupplementaryExam', recordId: record.id, subjects: ['Mathematics', 'Information Technology'], examDate: '2072-07-20' };
      expect((await send(await news(e.id, exam)))[0]!.text).toBe('Mafed Academy: Hana Sms may take a supplementary exam in Mathematics and Information Technology, on 2072-07-20.');
      await db.supplementaryExamRecord.update({ where: { id: record.id }, data: { status: 'Cancelled' } });
      const g = email.sent;
      await process1(await news(e.id, exam));
      expect(email.sent).toBe(g);
      const [result] = await send(await news(e.id, { news: 'SupplementaryResult', recordId: record.id }));
      expect(result!.text).not.toMatch(/pass|fail|\d/i);
      for (const m of await messages(f.phone)) expect(m.body.length).toBeLessThanOrEqual(160);
    });

    it('texts each family once when results are published, and only the corrected student after a correction', async () => {
      const [a, b, byEmail] = [await family(), await family(), await family({ channel: 'Email' })];
      const enrollments = await Promise.all([a, b, byEmail].map((f) => enroll(f.studentId)));
      const department = await db.department.create({ data: { code: `R${randomUUID().slice(0, 6)}`, name: `R ${randomUUID().slice(0, 6)}` } });
      const subject = await db.subject.create({ data: { code: `R${randomUUID().slice(0, 6)}`, name: 'Physics', departmentId: department.id } });
      const term = await db.term.create({ data: { academicYearId: year, name: 'Semester 1', sequenceNo: 1, startDate: new Date('2071-09-01'), endDate: new Date('2072-02-01') } });
      const exam = await db.examination.create({ data: { academicYearId: year, termId: term.id, gradeId: grade, name: 'Final Exam', examWindowStart: new Date('2072-01-10'), examWindowEnd: new Date('2072-01-20'), status: 'Closed' } });
      const publish = async (versionNo: number, extra: any = {}) => {
        const pub = await db.resultPublication.create({ data: { examinationId: exam.id, gradeId: grade, versionNo, publishedByUserId: actor } });
        await db.publishedResult.createMany({ data: enrollments.map((e) => ({ resultPublicationId: pub.id, studentEnrollmentId: e.id, subjectId: subject.id, finalScore: 61 })) });
        return event('results.published', 'ResultPublication', pub.id, { resultPublicationId: pub.id, examinationId: exam.id, examinationName: exam.name, versionNo, ...extra });
      };
      const sent = await send(await publish(1));
      expect(sent.map((m) => m.to).sort()).toEqual([a.phone, b.phone].sort());
      expect(sent[0]!.text).toBe('Mafed Academy: The Final Exam results of Hana Sms are ready. Please see the Parent Portal.');
      expect(email.sent).toBe(0); // the API sends these emails
      expect(await send(await publish(2))).toHaveLength(0); // another subject of the same examination
      const correctionRequestId = randomUUID();
      expect(await send(await publish(3, { correctionRequestId }))).toHaveLength(0);
      const corrected = await send(await news(enrollments[0]!.id, { news: 'ResultsCorrected', correctionRequestId, examinationName: exam.name }));
      expect(corrected.map((m) => m.to)).toEqual([a.phone]);
      expect(corrected[0]!.text).toContain('were corrected');
    });

    it('keeps email and SMS apart: a failed email does not repeat the SMS', async () => {
      const f = await family();
      const id = await news((await enroll(f.studentId)).id, promoted);
      email.ok = false;
      for (let i = 0; i < 3; i++) {
        await expect(process1(id)).rejects.toThrow();
        await new SmsSenderWorker(db).sendDue();
      }
      expect(received).toHaveLength(1);
    });
  });

  describe('announcements and meetings', () => {
    const enroll = (studentId: string, gradeId = grade) =>
      db.studentEnrollment.create({ data: { studentId, academicYearId: year, gradeId, status: 'Active', enrolledAt: new Date() } });
    const announce = async (audienceScope: string, audienceFilterJson: any = undefined) => {
      const a = await db.announcement.create({ data: { title: `Notice ${randomUUID().slice(0, 8)}`, bodySanitized: 'x', audienceScope, audienceFilterJson, status: 'Published', publishedAt: new Date() } });
      return { id: a.id as string, title: a.title as string, eventId: await event('announcement.published', 'Announcement', a.id, { announcementId: a.id, title: a.title, audienceScope }) };
    };
    const told = (id: string) => db.outboxEvent.findMany({ where: { eventType: 'announcement.recipient', aggregateId: id }, orderBy: { availableAt: 'asc' } });
    const toldUsers = async (id: string) => (await told(id)).map((e: any) => e.payload.userId);
    /** Grade 11, without the students of earlier tests. */
    const newGrade = async () => {
      const own = (await db.grade.findFirst({ where: { gradeNumber: 11 } })) ?? (await db.grade.create({ data: { name: 'Grade 11', gradeNumber: 11 } }));
      await db.studentEnrollment.updateMany({ where: { gradeId: own.id }, data: { status: 'Completed' } });
      return own.id as string;
    };

    it('tells only the families of the grade, or only staff, and nobody when the audience is unknown', async () => {
      const own = await newGrade();
      const [inside, outside, removed] = [await family(), await family(), await family()];
      await enroll(inside.studentId, own);
      await enroll(outside.studentId);
      await enroll(removed.studentId, own);
      await db.parentStudentLink.updateMany({ where: { studentId: removed.studentId }, data: { isActive: false } });
      const toGrade = await announce('Grade', { gradeId: own });
      await process1(toGrade.eventId);
      expect(await toldUsers(toGrade.id)).toEqual([inside.userId]);

      const role = (await db.role.findUnique({ where: { code: 'ACT-08' } })) ?? (await db.role.create({ data: { code: 'ACT-08', name: 'Teacher' } }));
      const teacher = (await person('Teacher', newPhone(), true)).userAccount.id;
      await db.userRole.create({ data: { userId: teacher, roleId: role.id } });
      const toStaff = await announce('Role', { roleCodes: ['ACT-08'] });
      await process1(toStaff.eventId);
      expect(await toldUsers(toStaff.id)).toContain(teacher);
      expect(await toldUsers(toStaff.id)).not.toContain(inside.userId);

      for (const unknown of [await announce('Grade'), await announce('Role')]) {
        await process1(unknown.eventId);
        expect(await told(unknown.id)).toHaveLength(0);
      }
      expect(received).toHaveLength(0);
    });

    it('reaches more than 100 people, in steps, and tells each one on their own', async () => {
      const own = await newGrade();
      const f = await family();
      await enroll(f.studentId, own);
      const studentPeople = await Promise.all(Array.from({ length: 120 }, () => person('Many', newPhone(), true)));
      const students = await Promise.all(studentPeople.map((p) => db.student.create({ data: { personId: p.id, studentCode: `M/${randomUUID().slice(0, 10)}`, enrolledByUserId: actor } })));
      await db.studentEnrollment.createMany({ data: students.map((s: any) => ({ studentId: s.id, academicYearId: year, gradeId: own, status: 'Active', enrolledAt: new Date() })) });
      const a = await announce('Grade', { gradeId: own });
      await process1(a.eventId);
      const events = await told(a.id);
      expect(new Set(events.map((e: any) => e.payload.userId)).size).toBe(121);
      expect(events.at(-1).availableAt.getTime() - events[0].availableAt.getTime()).toBe(4 * 30_000);

      await process1(events[0].id);
      expect(email.last).toMatchObject({ recipientUserId: events[0].payload.userId, category: 'Announcement', title: a.title });
      const sent = email.sent;
      await db.announcement.update({ where: { id: a.id }, data: { status: 'Withdrawn' } });
      await process1(events[1].id);
      expect(email.sent).toBe(sent);
      await db.outboxEvent.deleteMany({ where: { aggregateId: a.id } });
    });

    it('texts only guardians who chose SMS, and in an emergency every guardian, first', async () => {
      const own = await newGrade();
      const [chose, didNot, refused, noNotices] = [await family(), await family({ channel: 'Email' }), await family(), await family({ notify: false })];
      for (const f of [chose, didNot, refused, noNotices]) await enroll(f.studentId, own);
      await db.notificationPreference.create({ data: { userId: refused.userId, category: 'Announcement', sms: false } });
      const to = async (a: { eventId: string }) => {
        received.length = 0;
        await process1(a.eventId);
        await process1(a.eventId); // the same event again
        await new SmsSenderWorker(db).sendDue();
        return received.map((m) => m.to);
      };
      expect(await to(await announce('Grade', { gradeId: own }))).toEqual([]); // no SMS was asked for
      expect(await to(await announce('Grade', { gradeId: own, sms: { mode: 'Chosen', text: 'Sports day is on Friday.' } }))).toEqual([chose.phone]);
      expect(received[0].text).toBe('Mafed Academy: Sports day is on Friday.');

      const waiting = await family();
      await process1(await receipt(waiting.studentId));
      const all = await to(await announce('Grade', { gradeId: own, sms: { mode: 'Emergency', text: 'The school is closed today.' } }));
      expect(all.slice(0, 3).sort()).toEqual([chose.phone, didNot.phone, refused.phone].sort());
      expect(all[3]).toBe(waiting.phone);
      expect(all).toHaveLength(4);
    });

    it('does not send an SMS of an announcement that was withdrawn, or to a link that was removed', async () => {
      for (const stop of [
        (a: any) => db.announcement.update({ where: { id: a.id }, data: { status: 'Withdrawn' } }),
        (_a: any, f: any) => db.parentStudentLink.updateMany({ where: { studentId: f.studentId }, data: { isActive: false } }),
      ]) {
        const own = await newGrade();
        const f = await family();
        await enroll(f.studentId, own);
        const a = await announce('Grade', { gradeId: own, sms: { mode: 'Emergency', text: 'The school is closed today.' } });
        await process1(a.eventId);
        expect(await messages(f.phone)).toHaveLength(1);
        await stop(a, f);
        await new SmsSenderWorker(db).sendDue();
        expect(received).toHaveLength(0);
      }
    });

    it('tells the second guardian when the email of the first one fails, and retries only the first', async () => {
      const f = await family();
      const second = await person('Bekele', newPhone(), true);
      const guardian = await db.guardian.create({ data: { personId: second.id, preferredChannel: 'EMAIL' } });
      await db.parentStudentLink.create({ data: { guardianId: guardian.id, studentId: f.studentId, relationshipType: 'Father', verificationStatus: 'Verified', isActive: true, notificationAccess: true } });
      const e = await enroll(f.studentId);
      const at = new Date('2071-01-05T07:00:00Z');
      const meeting = await db.meetingRequest.create({ data: { requesterUserId: f.userId, staffUserId: actor, studentId: f.studentId, proposedSlot: at, status: 'Accepted' } });
      const id = await event('student.news', 'StudentEnrollment', e.id, { news: 'MeetingScheduled', meetingId: meeting.id, at: at.toISOString() });

      const calls: any[] = [];
      let broken = true;
      const mail = {
        dispatch: async (dto: any) => {
          calls.push(dto);
          const ok = !(broken && dto.recipientUserId === f.userId);
          return { notificationId: dto.notificationId ?? `n-${dto.recipientUserId}`, emailSent: ok, inAppCreated: true, status: ok ? 'DELIVERED' : 'FAILED', emailDetail: 'x' };
        },
      };
      const attempt = async () => {
        calls.length = 0;
        await new OutboxPollerWorker(new QueueService(), db, mail as any).processSingleEvent(id).catch(() => undefined);
        return calls.map((c) => [c.recipientUserId, c.notificationId]);
      };
      const both = await attempt();
      expect(both).toHaveLength(2);
      expect(both).toEqual(expect.arrayContaining([[f.userId, undefined], [second.userAccount.id, undefined]]));
      // Again, but with the in-app notice the guardian already has, and without the other guardian.
      expect(await attempt()).toEqual([[f.userId, `n-${f.userId}`]]);
      broken = false;
      expect(await attempt()).toEqual([[f.userId, `n-${f.userId}`]]);
      expect((await db.outboxEvent.findUnique({ where: { id } })).status).toBe('Published');
    });

    it('invites the guardian to a meeting, tells them when it is cancelled, and nobody else', async () => {
      const [f, other] = [await family(), await family()];
      await db.parentStudentLink.updateMany({ where: { studentId: f.studentId }, data: { academicAccess: false } });
      const e = await enroll(f.studentId);
      await enroll(other.studentId);
      const at = new Date('2071-01-05T07:00:00Z'); // 10:00 in Addis Ababa
      const meeting = await db.meetingRequest.create({ data: { requesterUserId: f.userId, staffUserId: actor, studentId: f.studentId, proposedSlot: at, status: 'Accepted' } });
      const news = (kind: string, id = meeting.id) => event('student.news', 'StudentEnrollment', e.id, { news: kind, meetingId: id, at: at.toISOString() });
      const send = async (id: string) => {
        received.length = 0;
        await process1(id);
        await new SmsSenderWorker(db).sendDue();
        return received.map((m) => ({ to: m.to, text: m.text }));
      };
      expect(await send(await news('MeetingCancelled'))).toEqual([]); // it is not cancelled
      const invited = await news('MeetingScheduled');
      expect(await send(invited)).toEqual([{ to: f.phone, text: 'Mafed Academy: You are invited to a meeting at the school about Hana Sms on 5 Jan 2071, 10:00.' }]);
      expect(await send(invited)).toEqual([]);
      expect(email.last).toMatchObject({ recipientUserId: f.userId, category: 'Announcement' });
      await db.meetingRequest.update({ where: { id: meeting.id }, data: { status: 'Declined' } });
      expect((await send(await news('MeetingCancelled')))[0]!.text).toContain('on 5 Jan 2071, 10:00 is cancelled');
      expect(await messages(other.phone)).toHaveLength(0);
      const past = await db.meetingRequest.create({ data: { requesterUserId: f.userId, staffUserId: actor, studentId: f.studentId, proposedSlot: new Date('2020-01-01'), status: 'Accepted' } });
      expect(await send(await news('MeetingScheduled', past.id))).toEqual([]);
    });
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
