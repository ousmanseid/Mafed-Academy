/**
 * MAFED Academy SMIS — who gets an SMS, and which ones wait to be sent.
 *
 * An event adds one row per phone number to sms_message. The row's unique key makes a second copy of the same message
 * impossible, whatever happens to the email of the same event. sms-sender.worker.ts sends the rows.
 */

import { normalizeEthiopianPhone } from '@mafed/shared';
import type { WorkerDbClient } from '../db/prisma.js';
import { announcementSmsRecipients } from './announcement-news.js';
import { smsEthiopiaProblems, usesSmsEthiopia } from './sms-ethiopia.js';
import { studentNewsRecipients } from './student-news.js';

/** The Super Admin's on/off switch in system_config. A missing row means off. */
export const SMS_SWITCH_KEY = 'sms.enabled';

/** Settings that stop SMS from working. Names only, never values: the list is shown to the Super Admin. */
export function smsConfigProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  const ownFormat = usesSmsEthiopia(env);
  const problems = ['SMS_GATEWAY_URL', 'SMS_API_KEY', ...(ownFormat ? [] : ['SMS_SENDER_ID'])]
    .filter((name) => !env[name]?.trim())
    .map((name) => `${name} is missing`);
  const url = env.SMS_GATEWAY_URL?.trim();
  if (url && !isSafeGatewayUrl(url)) problems.push('SMS_GATEWAY_URL must be a valid https address');
  if (env.SMS_PROVIDER?.trim() === 'twilio') problems.push('SMS_PROVIDER twilio is not supported yet');
  if (ownFormat) problems.push(...smsEthiopiaProblems(env));
  return problems;
}

/** The key and the phone numbers travel in the request, so it must be encrypted. This computer itself is the exception. */
function isSafeGatewayUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  } catch {
    return false;
  }
}

export async function isSmsActive(prisma?: WorkerDbClient | null): Promise<boolean> {
  if (!prisma?.smsMessage || !prisma.systemConfig?.findUnique || smsConfigProblems().length > 0) return false;
  const row = await prisma.systemConfig.findUnique({ where: { key: SMS_SWITCH_KEY }, select: { valueJson: true } });
  return (row?.valueJson as { enabled?: unknown } | null)?.enabled === true;
}

/** Numbers typed or imported to fill a required field. They pass the format check but may belong to a stranger. */
export function isPlaceholderPhone(e164: string): boolean {
  return (
    /^\+251[79](\d)\1{7}$/.test(e164) || // +251900000000, +251911111111, ...
    ['+251911000000', '+251911000001', '+251911234567', '+251912345678'].includes(e164)
  );
}

/** +2519****344: enough to recognise a number, not enough to call it. */
export function maskPhone(phone: string): string {
  return phone.length < 9 ? '****' : `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}

export interface SmsRecipient {
  phone?: string | null;
  userId?: string | null;
  /** Set for guardians: used until the guardian makes a choice in the notification preferences. */
  preferredChannel?: string | null;
  /** Applicants gave their number for the application and have no account to choose with. */
  kind: 'guardian' | 'applicant';
}

export interface SmsDraft {
  /** Identifies the message without the number, e.g. `receipt:<payment id>`. */
  key: string;
  category: 'Academic' | 'Attendance' | 'Finance' | 'Announcement';
  template: string;
  body: string;
  expiresAt: Date;
  /** Not sent before this time. Default: at once. */
  sendAfter?: Date;
  sourceEventId?: string;
  /** An emergency: also to guardians who did not choose SMS. */
  everyone?: boolean;
}

/** Written by the API: a code somebody asked for, or news of a new account. Only while it is of use, and to the number on file now. */
async function accountSmsApplies(prisma: WorkerDbClient, kind: string, id: string, phone: string): Promise<boolean> {
  const select = { status: true, person: { select: { primaryPhone: true } } };
  let user: any;
  if (kind === 'account-code') {
    const code = await prisma.activationToken?.findUnique({ where: { id }, select: { consumedAt: true, expiresAt: true, user: { select } } });
    if (!code || code.consumedAt || code.expiresAt.getTime() <= Date.now()) return false;
    user = code.user;
  } else {
    user = await prisma.userAccount.findUnique?.({ where: { id }, select });
    if (!['PendingActivation', 'Invited'].includes(user?.status)) return false;
  }
  return normalizeEthiopianPhone(user?.person?.primaryPhone) === phone && !isPlaceholderPhone(phone);
}

/** The reason on an Expired row that was stopped because its message was no longer true or no longer wanted. */
export const NO_LONGER_APPLIES = 'NO_LONGER_APPLIES';

/** Each usable number once, for the recipients who want this kind of message by SMS. */
export async function wantedNumbers(prisma: WorkerDbClient, category: string, recipients: SmsRecipient[], everyone = false): Promise<Map<string, SmsRecipient>> {
  const guardianIds = recipients.flatMap((r) => (r.kind === 'guardian' && r.userId ? [r.userId] : []));
  const rows =
    guardianIds.length > 0 && !everyone && prisma.notificationPreference
      ? await prisma.notificationPreference.findMany({
          where: { userId: { in: guardianIds }, category },
          select: { userId: true, sms: true },
        })
      : [];
  const choice = new Map(rows.map((r) => [r.userId, r.sms]));

  const byPhone = new Map<string, SmsRecipient>();
  for (const r of recipients) {
    const wants = everyone || r.kind === 'applicant' || ((r.userId ? choice.get(r.userId) : null) ?? r.preferredChannel === 'SMS');
    if (!wants) continue;
    const phone = normalizeEthiopianPhone(r.phone);
    if (!phone || isPlaceholderPhone(phone) || byPhone.has(phone)) continue;
    byPhone.set(phone, r);
  }
  return byPhone;
}

/** Stores the message for every recipient who may and wants to get it. Returns how many were added. */
export async function enqueueSms(prisma: WorkerDbClient, draft: SmsDraft, recipients: SmsRecipient[]): Promise<number> {
  if (draft.expiresAt.getTime() <= Date.now()) return 0;

  const byPhone = await wantedNumbers(prisma, draft.category, recipients, draft.everyone);
  if (byPhone.size === 0) return 0;

  const keyOf = (phone: string) => `${draft.key}:${phone}`.slice(0, 200);
  const nextAttemptAt = draft.sendAfter ?? new Date();
  // Stopped before it went out, and true again: for example an absence that was corrected and then recorded once more.
  const revived = await prisma.smsMessage!.updateMany({
    where: { dedupeKey: { in: [...byPhone.keys()].map(keyOf) }, status: 'Expired', lastError: NO_LONGER_APPLIES },
    data: { status: 'Pending', lastError: null, nextAttemptAt, expiresAt: draft.expiresAt },
  });
  const { count } = await prisma.smsMessage!.createMany({
    data: [...byPhone].map(([phone, r]) => ({
      dedupeKey: keyOf(phone),
      sourceEventId: draft.sourceEventId ?? null,
      category: draft.category,
      template: draft.template,
      recipientUserId: r.userId ?? null,
      phone,
      body: draft.body,
      nextAttemptAt,
      expiresAt: draft.expiresAt,
    })),
    skipDuplicates: true,
  });
  return count + revived.count;
}

export const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000);

export const guardianLinkSelect = {
  guardian: {
    select: {
      preferredChannel: true,
      person: { select: { primaryPhone: true, userAccount: { select: { id: true } } } },
    },
  },
};

export function guardianRecipients(links: any[] | undefined): SmsRecipient[] {
  return (links ?? []).map((l) => ({
    kind: 'guardian',
    phone: l.guardian?.person?.primaryPhone,
    userId: l.guardian?.person?.userAccount?.id,
    preferredChannel: l.guardian?.preferredChannel,
  }));
}

export const personName = (p?: { firstName?: string | null; lastName?: string | null } | null) =>
  [p?.firstName, p?.lastName].filter(Boolean).join(' ');

/** Payment states that mean the school has the money. Any other state sends nothing. */
const PAID_STATUSES = new Set(['Verified', 'Allocated', 'Receipted']);

/** Who may be told about a payment: guardians who may see the finances, or the applicant. Null: the school does not have the money. */
async function receiptAudience(prisma: WorkerDbClient, paymentId: string): Promise<{ name: string; recipients: SmsRecipient[] } | null> {
  const payment = await prisma.payment?.findUnique({
    where: { id: paymentId },
    select: { status: true, studentId: true, applicationId: true },
  });
  if (!payment || !PAID_STATUSES.has(payment.status)) return null;
  if (payment.studentId) {
    const student = await prisma.student?.findUnique({
      where: { id: payment.studentId },
      select: {
        person: { select: { firstName: true, lastName: true } },
        parentStudentLinks: {
          where: { verificationStatus: 'Verified', notificationAccess: true, financialAccess: true, isActive: true },
          select: guardianLinkSelect,
        },
      },
    });
    return { name: personName(student?.person), recipients: guardianRecipients(student?.parentStudentLinks) };
  }
  if (payment.applicationId) {
    const app = await prisma.application?.findUnique({
      where: { id: payment.applicationId },
      select: { applicantPhone: true, studentName: true },
    });
    return { name: app?.studentName ?? '', recipients: [{ kind: 'applicant', phone: app?.applicantPhone }] };
  }
  return null;
}

/** The receipt of a verified payment, paid online or recorded by Finance. */
export async function enqueueReceiptSms(
  prisma: WorkerDbClient,
  input: { paymentId: string; receiptNumber: string; amount?: unknown; sourceEventId?: string },
): Promise<number> {
  if (!(await isSmsActive(prisma))) return 0;
  const audience = await receiptAudience(prisma, input.paymentId);
  if (!audience) return 0;
  const { name, recipients } = audience;
  return enqueueSms(
    prisma,
    {
      key: `receipt:${input.paymentId}`,
      category: 'Finance',
      template: 'PAYMENT_RECEIPT',
      body: `Mafed Academy: Payment received${input.amount ? `, ETB ${input.amount}` : ''}${name ? ` for ${name}` : ''}. Receipt ${input.receiptNumber}.`,
      expiresAt: hoursFromNow(24),
      sourceEventId: input.sourceEventId,
    },
    recipients,
  );
}

export interface FeeReminder {
  obligationId: string;
  studentId: string;
  studentName: string;
  unpaidEtb: number;
  unpaidFees: number;
  /** YYYY-MM-DD */
  firstDueDate: string;
}

const stillUnpaid = {
  status: { in: ['Unpaid', 'PartiallyPaid'] },
  invoice: { status: { in: ['Issued', 'PartiallyPaid'] } },
};

/** What is still unpaid of the fees in a reminder, read again because a family may have paid since. Null: nothing. */
export async function readFeeReminder(prisma: WorkerDbClient, enrollmentId: string, obligationIds: string[]): Promise<FeeReminder | null> {
  if (!prisma.monthlyObligation || !prisma.studentEnrollment || obligationIds.length === 0) return null;
  const [fees, [enrollment]] = await Promise.all([
    prisma.monthlyObligation.findMany({
      where: { id: { in: obligationIds }, ...stillUnpaid },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      select: { id: true, dueDate: true, amountDue: true, amountAllocated: true },
    }),
    prisma.studentEnrollment.findMany({
      where: { id: enrollmentId },
      select: { studentId: true, student: { select: { person: { select: { firstName: true, lastName: true } } } } },
    }),
  ]);
  if (fees.length === 0 || !enrollment) return null;
  return {
    obligationId: fees[0].id,
    studentId: enrollment.studentId,
    studentName: personName(enrollment.student?.person) || 'the student',
    unpaidEtb: fees.reduce((sum, f) => sum + Number(f.amountDue) - Number(f.amountAllocated), 0),
    unpaidFees: fees.length,
    firstDueDate: fees[0].dueDate.toISOString().slice(0, 10),
  };
}

/** "was" or "is", by the calendar in Addis Ababa. */
export const dueVerb = (dueDate: string) => (dueDate < new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10) ? 'was' : 'is');

/** Guardians who may see the fees of the student. */
async function feeGuardians(prisma: WorkerDbClient, studentId: string): Promise<SmsRecipient[]> {
  const student = await prisma.student?.findUnique({
    where: { id: studentId },
    select: {
      parentStudentLinks: {
        where: { verificationStatus: 'Verified', notificationAccess: true, financialAccess: true, isActive: true },
        select: guardianLinkSelect,
      },
    },
  });
  return guardianRecipients(student?.parentStudentLinks);
}

/** The amount stays out of the text: it is in the email and the portal. */
export async function enqueueFeeReminderSms(prisma: WorkerDbClient, reminder: FeeReminder, sourceEventId: string): Promise<number> {
  if (!(await isSmsActive(prisma))) return 0;
  return enqueueSms(
    prisma,
    {
      key: `fee-reminder:${reminder.obligationId}:${reminder.studentId}:${sourceEventId}`,
      category: 'Finance',
      template: 'FEE_REMINDER',
      body: `Mafed Academy: School fees for ${reminder.studentName} are not paid yet. The payment ${dueVerb(reminder.firstDueDate)} due on ${reminder.firstDueDate}. If you have paid, please ignore this.`,
      expiresAt: hoursFromNow(4),
      sourceEventId,
    },
    await feeGuardians(prisma, reminder.studentId),
  );
}

/** Teachers often correct the roll in the first minutes, so an absence waits before it is sent. */
export const ABSENCE_WAIT_MS = 30 * 60_000;

/** The students who are absent without an excuse on this day, as the school's records say now. */
async function absentWithoutExcuse(prisma: WorkerDbClient, date: string, who: Record<string, unknown>): Promise<any[]> {
  if (!prisma.studentEnrollment) return [];
  return prisma.studentEnrollment.findMany({
    where: { ...who, attendanceRecords: { some: { attendanceDate: new Date(`${date}T00:00:00Z`), status: 'AbsentUnexcused' } } },
    select: {
      studentId: true,
      student: {
        select: {
          person: { select: { firstName: true, lastName: true } },
          parentStudentLinks: {
            where: { verificationStatus: 'Verified', notificationAccess: true, isActive: true },
            select: guardianLinkSelect,
          },
        },
      },
    },
  });
}

/** One message per absent student and day, however many periods were missed or saved again. Never sent the next day. */
export async function enqueueAbsenceSms(
  prisma: WorkerDbClient,
  input: { studentEnrollmentIds: string[]; attendanceDate: string; sourceEventId?: string },
): Promise<number> {
  const endOfDay = new Date(`${input.attendanceDate}T23:59:59+03:00`); // Addis Ababa
  if (!(endOfDay.getTime() > Date.now()) || !(await isSmsActive(prisma))) return 0;
  const enrollments = await absentWithoutExcuse(prisma, input.attendanceDate, { id: { in: input.studentEnrollmentIds } });
  let added = 0;
  for (const e of enrollments) {
    added += await enqueueSms(
      prisma,
      {
        key: `absence:${input.attendanceDate}:${e.studentId}`,
        category: 'Attendance',
        template: 'ATTENDANCE_ALERT',
        body: `Mafed Academy: ${personName(e.student?.person) || 'Your child'} was marked absent on ${input.attendanceDate}. Please contact the school if you have a question.`,
        expiresAt: endOfDay,
        sendAfter: new Date(Date.now() + ABSENCE_WAIT_MS),
        sourceEventId: input.sourceEventId,
      },
      guardianRecipients(e.student?.parentStudentLinks),
    );
  }
  return added;
}

/** A message about an application, to the number written in it. */
export async function enqueueApplicantSms(
  prisma: WorkerDbClient,
  input: { phone?: string | null; key: string; template: string; body: string; sourceEventId?: string },
): Promise<number> {
  if (!(await isSmsActive(prisma))) return 0;
  return enqueueSms(
    prisma,
    {
      key: input.key,
      category: 'Announcement',
      template: input.template,
      body: input.body,
      expiresAt: hoursFromNow(24),
      sourceEventId: input.sourceEventId,
    },
    [{ kind: 'applicant', phone: input.phone }],
  );
}

/** The news of an application: when it is still true, and what it says. Never a reason: that is private and in the email. */
const ADMISSION_NEWS = {
  Submitted: {
    template: 'APPLICATION_CONFIRMATION',
    holdsFor: (status: string) => !['Draft', 'Withdrawn'].includes(status),
    text: (no: string) => `Your application ${no} has been received.`,
  },
  Approved: {
    template: 'ADMISSION_APPROVED',
    holdsFor: (status: string) =>
      ['ApprovedByAdmissions', 'FinancePending', 'FinanceRejected', 'PaymentVerified', 'RegistrationProcessing', 'Enrolled'].includes(status),
    text: (no: string) => `Application ${no} is approved by Admissions. Enrollment is not complete yet. Please see your application page for the next step.`,
  },
  NeedsCorrection: {
    template: 'ADMISSION_CORRECTION',
    holdsFor: (status: string) => status === 'NeedsCorrection',
    text: (no: string) => `Application ${no} needs a correction before we can continue. Please see your email or application page.`,
  },
  WaitingList: {
    template: 'ADMISSION_WAITING_LIST',
    holdsFor: (status: string) => status === 'WaitingList',
    text: (no: string) => `Application ${no} is on the waiting list. This is not an admission. We will tell you if this changes.`,
  },
  Rejected: {
    template: 'ADMISSION_REJECTED',
    holdsFor: (status: string) => status === 'Rejected',
    text: (no: string) => `Application ${no} was not accepted. Please see your email or application page for details.`,
  },
} as const;
export type AdmissionNews = keyof typeof ADMISSION_NEWS;
export const isAdmissionNews = (value: unknown): value is AdmissionNews =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(ADMISSION_NEWS, value);

const readApplication = (prisma: WorkerDbClient, id: string) =>
  prisma.application?.findUnique({ where: { id }, select: { status: true, applicantPhone: true, applicationNumber: true } });

/** An admission step, to the number written in the application. Once for each submission of the application. */
export async function enqueueAdmissionSms(
  prisma: WorkerDbClient,
  input: { applicationId: string; news: AdmissionNews; round: string; sourceEventId?: string },
): Promise<number> {
  if (!(await isSmsActive(prisma))) return 0;
  const app = await readApplication(prisma, input.applicationId);
  const news = ADMISSION_NEWS[input.news];
  if (!app || !news.holdsFor(app.status)) return 0;
  return enqueueApplicantSms(prisma, {
    phone: app.applicantPhone,
    key: `admission:${input.news}:${input.applicationId}:${input.round}`,
    template: news.template,
    body: `Mafed Academy: ${news.text(app.applicationNumber)}`,
    sourceEventId: input.sourceEventId,
  });
}

/**
 * Asked just before sending, because a message can wait: is it still true, and does this number still belong to someone
 * who may and wants to get it? A refund, a paid fee, a corrected absence, a removed link, a changed choice or a new admission
 * decision stops it.
 */
export async function stillApplies(prisma: WorkerDbClient, row: { dedupeKey: string; category: string; phone: string; recipientUserId?: string | null }): Promise<boolean> {
  const [kind, first = '', second = '', third = ''] = row.dedupeKey.split(':');
  if (kind === 'account-code' || kind === 'account-ready') return accountSmsApplies(prisma, kind, first, row.phone);
  let recipients: SmsRecipient[];
  let everyone = false;
  if (kind === 'receipt') recipients = (await receiptAudience(prisma, first))?.recipients ?? [];
  else if (kind === 'absence') {
    const absent = await absentWithoutExcuse(prisma, first, { studentId: second });
    recipients = absent.flatMap((e) => guardianRecipients(e.student?.parentStudentLinks));
  } else if (kind === 'admission' && isAdmissionNews(first)) {
    const app = await readApplication(prisma, second);
    recipients = app && ADMISSION_NEWS[first].holdsFor(app.status) ? [{ kind: 'applicant', phone: app.applicantPhone }] : [];
  } else if (kind === 'fee-reminder') {
    const unpaid = await prisma.monthlyObligation?.findMany({ where: { id: first, ...stillUnpaid }, select: { id: true } });
    recipients = unpaid?.length ? await feeGuardians(prisma, second) : [];
  } else if (kind === 'student') {
    recipients = await studentNewsRecipients(prisma, first, second, third);
  } else if (kind === 'announcement') {
    ({ recipients, everyone } = await announcementSmsRecipients(prisma, first, row.recipientUserId));
  } else return true;
  return (await wantedNumbers(prisma, row.category, recipients, everyone)).has(row.phone);
}
