import type { Prisma } from '@prisma/client';

/** Also read by the worker (student-news.ts), which writes the notices and the SMS. */
export const STUDENT_NEWS_EVENT = 'student.news';

export type StudentNews =
  | { news: 'Registered' | 'Promoted' | 'Repeating'; gradeName: string; yearName: string; applicationId?: string }
  | { news: 'SectionAssigned'; sectionId: string; sectionName: string }
  | { news: 'SupplementaryExam'; recordId: string; subjects: string[]; examDate: string | null }
  | { news: 'SupplementaryResult'; recordId: string }
  | { news: 'MeetingScheduled' | 'MeetingCancelled'; meetingId: string; at: string }
  | { news: 'GraduationApproved'; caseId: string; yearName: string }
  | { news: 'DocumentIssued'; documentId: string; documentLabel: string; documentNumber: string }
  | { news: 'TransferRequested' | 'TransferApproved' | 'TransferRejected' | 'TransferCompleted'; transferRequestId: string; destinationSchool: string; note?: string | null }
  | { news: 'ResultsCorrected'; correctionRequestId: string; examinationName: string };

export type StudentNewsRow = StudentNews & {
  studentEnrollmentId: string;
  /** The API already sends the emails of this step: only the SMS is left to do. */
  smsOnly?: boolean;
  /** Not handled before this time. Default: at once. */
  availableAt?: Date;
};

/** A new student's guardian is linked just after the registration is saved, so the message waits for it. */
export const afterGuardianLink = () => new Date(Date.now() + 2 * 60_000);

/** Saved in the same transaction as the step itself, so nothing is announced that was not saved. */
export async function emitStudentNewsTx(tx: Prisma.TransactionClient, rows: StudentNewsRow[]): Promise<void> {
  if (rows.length === 0) return;
  await tx.outboxEvent.createMany({
    data: rows.map(({ studentEnrollmentId, availableAt, ...payload }) => ({
      eventType: STUDENT_NEWS_EVENT,
      aggregateType: 'StudentEnrollment',
      aggregateId: studentEnrollmentId,
      payload,
      ...(availableAt ? { availableAt } : {}),
    })),
  });
}
