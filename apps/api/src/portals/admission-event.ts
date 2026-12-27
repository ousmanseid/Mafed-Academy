import type { Prisma } from '@prisma/client';
import { OutboxEventType } from '@mafed/shared';

/** What the applicant is told by SMS. The names are the application's own statuses, except Approved. */
export type AdmissionNews = 'Submitted' | 'Approved' | 'NeedsCorrection' | 'WaitingList' | 'Rejected';

/**
 * Saved in the same transaction as the admission step itself, after its status history row. It is for the SMS only: the
 * API sends the emails. `round` is the submission the news is about, so the same news is told once per submission even
 * when an officer saves it twice, and again after the applicant has corrected and resubmitted.
 */
export async function emitAdmissionNewsTx(tx: Prisma.TransactionClient, applicationId: string, news: AdmissionNews): Promise<void> {
  const round = await tx.applicationStatusHistory.findFirst({
    where: { applicationId, toStatus: 'Submitted' },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  });
  await tx.outboxEvent.create({
    data: {
      eventType:
        news === 'Submitted' ? OutboxEventType.EV_01_APPLICATION_SUBMITTED : OutboxEventType.EV_02_ADMISSION_DECISION_OR_OFFER,
      aggregateType: 'Application',
      aggregateId: applicationId,
      payload: { applicationId, admissionNews: news, round: round?.id ?? 'first', smsOnly: true },
      status: 'Pending',
      attempts: 0,
    },
  });
}
