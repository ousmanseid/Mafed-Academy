/**
 * MAFED Academy SMIS — news about a student: registration, promotion, repeating, section, supplementary exams, results,
 * graduation, transfer and official documents.
 *
 * The API saves the event with the step itself (events/student-news-event.ts). Here it becomes the text of the notices,
 * and the SMS for guardians who chose SMS. Marks and pass or fail are never in an SMS: it says where to look.
 */

import type { WorkerDbClient } from '../db/prisma.js';
import { enqueueSms, guardianRecipients, hoursFromNow, isSmsActive, personName, wantedNumbers, type SmsRecipient } from './sms-outbox.js';

const NEWS = ['Registered', 'Promoted', 'Repeating', 'SectionAssigned', 'SupplementaryExam', 'SupplementaryResult', 'ResultsCorrected', 'MeetingScheduled', 'MeetingCancelled', 'GraduationApproved', 'DocumentIssued', 'TransferRequested', 'TransferApproved', 'TransferRejected', 'TransferCompleted'] as const;
export type StudentNewsKind = (typeof NEWS)[number];
export const isStudentNews = (value: unknown): value is StudentNewsKind => NEWS.includes(value as StudentNewsKind);

/** Guardians who may get notices and may see the student's school record. */
const academicLinks = { verificationStatus: 'Verified', notificationAccess: true, academicAccess: true, isActive: true };
/** A meeting is with the guardians: they are invited whether or not they may see marks, and the student gets no notice. */
const meetingLinks = { verificationStatus: 'Verified', notificationAccess: true, isActive: true };
const isMeeting = (news: string) => news.startsWith('Meeting');
const selectStudent = (links: Record<string, unknown>) => ({
  id: true,
  studentId: true,
  status: true,
  sectionId: true,
  student: {
    select: {
      person: { select: { firstName: true, lastName: true, primaryEmail: true, userAccount: { select: { id: true, email: true } } } },
      parentStudentLinks: {
        where: links,
        select: {
          guardian: {
            select: {
              preferredChannel: true,
              person: { select: { firstName: true, lastName: true, primaryEmail: true, primaryPhone: true, userAccount: { select: { id: true, email: true } } } },
            },
          },
        },
      },
    },
  },
});

async function readEnrollment(prisma: WorkerDbClient, news: string, id: string): Promise<any | null> {
  const select = selectStudent(isMeeting(news) ? meetingLinks : academicLinks);
  return (await prisma.studentEnrollment?.findMany({ where: { id }, select, take: 1 }))?.[0] ?? null;
}

/** What tells this message apart from others of its kind for the same student. */
const refOf = (news: StudentNewsKind, enrollmentId: string, p: Record<string, any>): string =>
  String(p.applicationId ?? p.meetingId ?? p.recordId ?? p.correctionRequestId ?? p.caseId ?? p.documentId ?? p.transferRequestId ?? (news === 'SectionAssigned' ? p.sectionId : enrollmentId));

const TRANSFER_HOLDS: Record<string, string[]> = {
  TransferRequested: ['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED', 'APPROVED', 'COMPLETED'],
  TransferApproved: ['APPROVED', 'COMPLETED'],
  TransferRejected: ['REJECTED'],
  TransferCompleted: ['COMPLETED'],
};

/** Is it still so? A registration can be cancelled and a supplementary exam withdrawn before the message goes out. */
async function holds(prisma: WorkerDbClient, news: string, enrollment: any, ref: string): Promise<boolean> {
  if (['Registered', 'Promoted', 'Repeating'].includes(news)) return ['Pending', 'Active', 'Repeating'].includes(enrollment.status);
  if (news === 'SectionAssigned') return enrollment.sectionId === ref;
  if (news === 'SupplementaryExam') {
    const record = await prisma.supplementaryExamRecord?.findUnique({ where: { id: ref }, select: { status: true } });
    return ['Authorized', 'Scheduled'].includes(record?.status);
  }
  if (news === 'GraduationApproved') return (await prisma.studentStatusCase?.findUnique({ where: { id: ref }, select: { status: true } }))?.status === 'Approved';
  if (news === 'DocumentIssued') return (await prisma.officialDocument?.findUnique({ where: { id: ref }, select: { status: true } }))?.status === 'Valid';
  const still = TRANSFER_HOLDS[news];
  if (still) return still.includes((await prisma.studentTransferRequest?.findUnique({ where: { id: ref }, select: { status: true } }))?.status);
  if (isMeeting(news)) {
    const meeting = await prisma.meetingRequest?.findUnique({ where: { id: ref }, select: { status: true, proposedSlot: true } });
    return meeting?.status === (news === 'MeetingScheduled' ? 'Accepted' : 'Declined') && meeting.proposedSlot.getTime() > Date.now();
  }
  return true;
}

/** For example "5 Jan 2027, 10:00", by the clock in Addis Ababa. */
const schoolTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

function write(news: StudentNewsKind, name: string, p: Record<string, any>): { title: string; body: string; sms: string | null } {
  const portal = 'Please see the Parent Portal.';
  switch (news) {
    case 'Registered':
      return { title: 'Registration Completed', body: `${name} is registered in ${p.gradeName} for ${p.yearName}.`, sms: `${name} is registered in ${p.gradeName} for ${p.yearName}.` };
    case 'Promoted':
      return {
        title: 'Promoted to the Next Grade',
        body: `${name} is promoted and registered in ${p.gradeName} for ${p.yearName}.`,
        sms: `${name} is promoted to ${p.gradeName} for ${p.yearName}.`,
      };
    case 'Repeating': {
      const text = `${name} will repeat ${p.gradeName} in ${p.yearName}.`;
      return { title: 'Registration for the Next Academic Year', body: `${text} The results are in the portal. Please contact the school if you have a question.`, sms: `${text} Please contact the school if you have a question.` };
    }
    case 'SectionAssigned':
      return { title: 'Class Section', body: `${name} is now in section ${String(p.sectionName).replace(/^section\s+/i, '')}. The class timetable is in the portal.`, sms: null };
    case 'SupplementaryExam': {
      const subjects: string[] = Array.isArray(p.subjects) ? p.subjects : [];
      const when = p.examDate ? `on ${p.examDate}` : 'on a date the school will announce';
      const short = subjects.length > 0 && subjects.length <= 2 ? subjects.join(' and ') : `${subjects.length} subjects`;
      return {
        title: 'Supplementary Examination',
        body: `${name} may take a supplementary examination ${when}.\n\nSubjects: ${subjects.join(', ')}.`,
        sms: `${name} may take a supplementary exam in ${short}, ${when}.`,
      };
    }
    case 'SupplementaryResult':
      return {
        title: 'Supplementary Examination Result',
        body: `The supplementary examination result of ${name} is ready. You can see it in the portal.`,
        sms: `The supplementary exam result of ${name} is ready. ${portal}`,
      };
    case 'ResultsCorrected':
      return {
        title: 'Results Corrected',
        body: `The ${p.examinationName} results of ${name} were corrected. The new results are in the portal.`,
        sms: `The ${p.examinationName} results of ${name} were corrected. ${portal}`,
      };
    case 'MeetingScheduled': {
      const text = `You are invited to a meeting at the school about ${name} on ${schoolTime(p.at)}.`;
      return { title: 'Meeting at the School', body: `${text} Please contact the school if you cannot come.`, sms: text };
    }
    case 'MeetingCancelled': {
      const text = `The meeting about ${name} on ${schoolTime(p.at)} is cancelled.`;
      return { title: 'Meeting Cancelled', body: text, sms: text };
    }
    case 'GraduationApproved': {
      const text = `The graduation of ${name} (${p.yearName}) is approved.`;
      return { title: 'Graduation Approved', body: `Congratulations! ${text} The graduation certificate and the final transcript will be in the portal when the Registrar issues them.`, sms: `Congratulations! ${text}` };
    }
    case 'DocumentIssued': {
      const label = String(p.documentLabel).toLowerCase();
      return { title: `${p.documentLabel} Ready`, body: `The ${label} of ${name} is issued (document number ${p.documentNumber}). It can be downloaded in the portal.`, sms: `The ${label} of ${name} is ready. ${portal}` };
    }
    case 'TransferRequested': {
      const text = `The school received the transfer request of ${name} to ${p.destinationSchool}.`;
      return { title: 'Transfer Request Received', body: `${text} Its status is in the portal. ${name} stays a student of the school until the Registrar completes the transfer.`, sms: text };
    }
    case 'TransferApproved': {
      const text = `The transfer of ${name} to ${p.destinationSchool} is approved.`;
      return { title: 'Transfer Approved', body: `${text} The Registrar will complete it on the transfer date.`, sms: text };
    }
    case 'TransferRejected':
      return {
        title: 'Transfer Request Not Approved',
        body: `The transfer request of ${name} to ${p.destinationSchool} was not approved.${p.note ? `\n\nReason: ${p.note}` : ''}\n\nPlease contact the Registrar if you have a question.`,
        sms: `The transfer request of ${name} was not approved. ${portal}`,
      };
    case 'TransferCompleted': {
      const text = `The transfer of ${name} to ${p.destinationSchool} is completed.`;
      return { title: 'Transfer Completed', body: `${text} All academic records and receipts stay available in the portal.`, sms: text };
    }
  }
}

export interface StudentNewsMessage {
  category: 'Academic' | 'Announcement';
  smsExpiresAt: Date;
  title: string;
  body: string;
  sms: string | null;
  key: string;
  recipients: SmsRecipient[];
  targets: Array<{ userId?: string; email?: string | null; name?: string | null }>;
}

/** The message of one event, with the records as they are now. Null: it is no longer true. */
export async function readStudentNews(prisma: WorkerDbClient, news: StudentNewsKind, enrollmentId: string, payload: Record<string, any>): Promise<StudentNewsMessage | null> {
  const enrollment = await readEnrollment(prisma, news, enrollmentId);
  const ref = refOf(news, enrollmentId, payload);
  if (!enrollment || !(await holds(prisma, news, enrollment, ref))) return null;
  const { person, parentStudentLinks: links } = enrollment.student;
  return {
    ...write(news, personName(person) || 'The student', payload),
    category: isMeeting(news) ? 'Announcement' : 'Academic',
    smsExpiresAt: new Date(Math.min(hoursFromNow(24).getTime(), isMeeting(news) ? Date.parse(payload.at) : Infinity)),
    key: `student:${news}:${enrollmentId}:${ref}`,
    recipients: await recipientsOf(prisma, news, enrollment, ref),
    targets: [...(isMeeting(news) ? [] : [person]), ...links.map((l: any) => l.guardian?.person)]
      .filter(Boolean)
      .map((p: any) => ({ userId: p.userAccount?.id, email: p.primaryEmail || p.userAccount?.email, name: personName(p) })),
  };
}

/** The guardians, and for an applicant who was just registered also the number written in the application. */
async function recipientsOf(prisma: WorkerDbClient, news: string, enrollment: any, ref: string): Promise<SmsRecipient[]> {
  const recipients = guardianRecipients(enrollment.student.parentStudentLinks);
  if (news === 'Registered' && ref !== enrollment.id) {
    const app = await prisma.application?.findUnique({ where: { id: ref }, select: { applicantPhone: true } });
    if (app?.applicantPhone) recipients.push({ kind: 'applicant', phone: app.applicantPhone });
  }
  return recipients;
}

export async function enqueueStudentNewsSms(prisma: WorkerDbClient, message: StudentNewsMessage, sourceEventId?: string): Promise<number> {
  if (!message.sms || !(await isSmsActive(prisma))) return 0;
  return enqueueSms(prisma, { ...draft(message.key, message.sms, sourceEventId), category: message.category, expiresAt: message.smsExpiresAt }, message.recipients);
}

const draft = (key: string, text: string, sourceEventId?: string) => ({
  key,
  category: 'Academic' as const,
  template: 'STUDENT_NEWS',
  body: `Mafed Academy: ${text}`,
  expiresAt: hoursFromNow(24),
  sourceEventId,
});

/** One SMS per student and examination, however many times or subjects at a time its results are published. */
export async function enqueueResultsSms(
  prisma: WorkerDbClient,
  input: { resultPublicationId: string; examinationId: string; examinationName: string; sourceEventId?: string },
): Promise<number> {
  if (!prisma.studentEnrollment || !(await isSmsActive(prisma))) return 0;
  const enrollments = await prisma.studentEnrollment.findMany({
    where: {
      publishedResults: { some: { resultPublicationId: input.resultPublicationId } },
      student: { parentStudentLinks: { some: academicLinks } },
    },
    select: selectStudent(academicLinks),
  });
  // One look at the choices of all guardians. Most families need no further query.
  const wanted = await wantedNumbers(prisma, 'Academic', enrollments.flatMap((e) => guardianRecipients(e.student.parentStudentLinks)));
  const userIds = new Set([...wanted.values()].map((r) => r.userId));
  const phones = new Set([...wanted.values()].map((r) => r.phone));
  const families = enrollments
    .map((e) => ({ e, recipients: guardianRecipients(e.student.parentStudentLinks).filter((r) => userIds.has(r.userId) || phones.has(r.phone)) }))
    .filter((f) => f.recipients.length > 0);
  let added = 0;
  for (let i = 0; i < families.length; i += 10) {
    const counts = await Promise.all(
      families.slice(i, i + 10).map(({ e, recipients }) =>
        enqueueSms(
          prisma,
          draft(
            `student:Results:${e.id}:${input.examinationId}`,
            `The ${input.examinationName} results of ${personName(e.student.person) || 'the student'} are ready. Please see the Parent Portal.`,
            input.sourceEventId,
          ),
          recipients,
        ),
      ),
    );
    added += counts.reduce((a, b) => a + b, 0);
  }
  return added;
}

/** Asked just before sending: who may still get this message? Nobody when it is no longer true. */
export async function studentNewsRecipients(prisma: WorkerDbClient, news: string, enrollmentId: string, ref: string): Promise<SmsRecipient[]> {
  const enrollment = await readEnrollment(prisma, news, enrollmentId);
  if (!enrollment || !(await holds(prisma, news, enrollment, ref))) return [];
  return recipientsOf(prisma, news, enrollment, ref);
}
