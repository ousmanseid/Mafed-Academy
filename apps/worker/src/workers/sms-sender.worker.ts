/**
 * MAFED Academy SMIS — sends the waiting rows of sms_message (INT-02).
 *
 * Each row is claimed before it is sent, so two workers never send the same one. Only a failure that proves the message
 * did not go out is tried again. When that is not certain the row becomes Unknown and is left alone: a missing SMS is
 * better than the same SMS twice.
 */

import type { WorkerDbClient } from '../db/prisma.js';
import { readSmsEthiopiaDelivery, sendViaSmsEthiopia, usesSmsEthiopia } from './sms-ethiopia.js';
import { NO_LONGER_APPLIES, isSmsActive, maskPhone, smsConfigProblems, stillApplies } from './sms-outbox.js';

const MAX_ATTEMPTS = 4;
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000];
const BATCH_SIZE = 10;
/** A claimed row this old belongs to a worker that stopped while sending. */
const STALE_CLAIM_MS = 5 * 60_000;

/** The connection was never made, so nothing was sent. */
const NOT_SENT_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);

export type SmsSendOutcome =
  | { kind: 'accepted'; providerMessageId: string | null }
  | { kind: 'retry' | 'failed' | 'unknown'; error: string };

/** Whether an accepted message arrived is asked for this long; the first time after a minute, then less and less often. */
const DELIVERY_WINDOW_MS = 48 * 3_600_000;
const FIRST_DELIVERY_CHECK_MS = 60_000;

/** SMS Ethiopia, or the generic gateway: POST { to, sender, text } with a Bearer key. Errors are codes only, never the provider's text. */
export async function sendViaGateway(message: { phone: string; body: string }, timeoutMs = 10_000): Promise<SmsSendOutcome> {
  let res: Response;
  try {
    if (usesSmsEthiopia()) return await sendViaSmsEthiopia(message, timeoutMs);
    res = await fetch(process.env.SMS_GATEWAY_URL!.trim(), {
      method: 'POST',
      redirect: 'manual', // never carry the key to another address
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${process.env.SMS_API_KEY!.trim()}`,
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ to: message.phone, sender: process.env.SMS_SENDER_ID!.trim(), text: message.body }),
    });
  } catch (err: any) {
    const code = String(err?.cause?.code ?? err?.name ?? 'NETWORK_ERROR').slice(0, 60);
    return { kind: NOT_SENT_CODES.has(code) ? 'retry' : 'unknown', error: code };
  }
  if (res.ok) {
    const body: any = await res.json().catch(() => null);
    const id = body?.messageId ?? body?.message_id ?? body?.id;
    return { kind: 'accepted', providerMessageId: typeof id === 'string' || typeof id === 'number' ? String(id).slice(0, 120) : null };
  }
  await res.body?.cancel().catch(() => undefined);
  const error = `HTTP_${res.status}`;
  if (res.status === 429 || res.status === 503) return { kind: 'retry', error };
  // A gateway error or timeout can come after the message was passed on.
  if (res.status >= 500 || res.status === 408) return { kind: 'unknown', error };
  return { kind: 'failed', error };
}

/** A sent code has no reason to stay readable in the database. */
const wipedText = (row: { category: string }) => (row.category === 'Account' ? { body: '(hidden)' } : {});

export interface SmsRunResult {
  accepted: number;
  retrying: number;
  failed: number;
  unknown: number;
}

export class SmsSenderWorker {
  constructor(
    private readonly prisma?: WorkerDbClient | null,
    private readonly send: typeof sendViaGateway = sendViaGateway,
  ) {}

  public async sendDue(): Promise<SmsRunResult> {
    const result: SmsRunResult = { accepted: 0, retrying: 0, failed: 0, unknown: 0 };
    const prisma = this.prisma;
    if (!prisma || !(await isSmsActive(prisma))) return result;
    const sms = prisma.smsMessage!;
    const now = new Date();

    // Different rows, so they need not wait for each other. Both must be done before the due messages are read.
    await Promise.all([
      sms.updateMany({
        where: { status: 'Sending', claimedAt: { lte: new Date(now.getTime() - STALE_CLAIM_MS) } },
        data: { status: 'Unknown', lastError: 'WORKER_STOPPED_WHILE_SENDING' },
      }),
      sms.updateMany({ where: { status: 'Pending', expiresAt: { lte: now } }, data: { status: 'Expired' } }),
    ]);

    const due = await sms.findMany({
      where: { status: 'Pending', nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take: BATCH_SIZE,
      select: { id: true, phone: true, body: true, attempts: true, dedupeKey: true, category: true, recipientUserId: true },
    });
    for (const row of due) {
      if (!(await isSmsActive(prisma))) break; // switched off in the middle of a batch
      if (!(await stillApplies(prisma, row))) {
        await sms.updateMany({ where: { id: row.id, status: 'Pending' }, data: { status: 'Expired', lastError: NO_LONGER_APPLIES } });
        continue;
      }
      const claimed = await sms.updateMany({
        where: { id: row.id, status: 'Pending', expiresAt: { gt: new Date() } },
        data: { status: 'Sending', claimedAt: new Date(), attempts: { increment: 1 } },
      });
      if (claimed.count === 0) continue;

      const attempt = row.attempts + 1;
      const outcome = await this.send(row);
      if (outcome.kind === 'accepted') {
        result.accepted += 1;
        await sms.updateMany({
          where: { id: row.id, status: 'Sending' },
          data: {
            status: 'Accepted',
            acceptedAt: new Date(),
            providerMessageId: outcome.providerMessageId,
            lastError: null,
            ...wipedText(row),
            nextAttemptAt: new Date(Date.now() + FIRST_DELIVERY_CHECK_MS), // from now on: the next delivery check
          },
        });
        continue;
      }
      const retry = outcome.kind === 'retry' && attempt < MAX_ATTEMPTS;
      const status = retry ? 'Pending' : outcome.kind === 'unknown' ? 'Unknown' : 'Failed';
      await sms.updateMany({
        where: { id: row.id, status: 'Sending' },
        data: {
          status,
          lastError: outcome.error,
          ...(retry ? { nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MS[attempt - 1]!) } : wipedText(row)),
        },
      });
      if (retry) result.retrying += 1;
      else if (status === 'Unknown') result.unknown += 1;
      else result.failed += 1;
      console.warn(`[SmsSender] ${row.id} to ${maskPhone(row.phone)}: ${outcome.error}, now ${status} (attempt ${attempt})`);
    }
    return result;
  }

  /** Asks the provider whether accepted messages arrived. Sends nothing, so it also runs while SMS is switched off. */
  public async checkDelivery(): Promise<number> {
    const sms = this.prisma?.smsMessage;
    if (!sms || !usesSmsEthiopia() || smsConfigProblems().length > 0) return 0;
    const now = Date.now();
    const waiting = await sms.findMany({
      where: { status: 'Accepted', nextAttemptAt: { lte: new Date(now) }, acceptedAt: { gt: new Date(now - DELIVERY_WINDOW_MS) }, providerMessageId: { not: null } },
      orderBy: { nextAttemptAt: 'asc' },
      take: BATCH_SIZE,
      select: { id: true, providerMessageId: true, acceptedAt: true },
    });
    let settled = 0;
    for (const row of waiting) {
      const answer = await readSmsEthiopiaDelivery(row.providerMessageId);
      const age = now - row.acceptedAt.getTime();
      const wait = answer === 'not-found' ? DELIVERY_WINDOW_MS : Math.min(Math.max(age, FIRST_DELIVERY_CHECK_MS), 3_600_000);
      const data =
        answer === 'delivered'
          ? { status: 'Delivered', deliveredAt: new Date() }
          : answer === 'undelivered'
            ? { status: 'Failed', lastError: 'UNDELIVERED' }
            : { nextAttemptAt: new Date(now + wait) };
      await sms.updateMany({ where: { id: row.id, status: 'Accepted', providerMessageId: row.providerMessageId }, data });
      if ('status' in data) settled += 1;
      if (answer === 'no-answer') break; // provider down or limit reached: the others wait for the next run
    }
    return settled;
  }
}
