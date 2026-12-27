/**
 * MAFED Academy SMIS — sends the waiting rows of sms_message (INT-02).
 *
 * Each row is claimed before it is sent, so two workers never send the same one. Only a failure that proves the message
 * did not go out is tried again. When that is not certain the row becomes Unknown and is left alone: a missing SMS is
 * better than the same SMS twice.
 */

import type { WorkerDbClient } from '../db/prisma.js';
import { NO_LONGER_APPLIES, isSmsActive, maskPhone, stillApplies } from './sms-outbox.js';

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

/** The generic gateway: POST { to, sender, text } with a Bearer key. Errors are codes only, never the provider's text. */
export async function sendViaGateway(message: { phone: string; body: string }, timeoutMs = 10_000): Promise<SmsSendOutcome> {
  let res: Response;
  try {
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

    await sms.updateMany({
      where: { status: 'Sending', claimedAt: { lte: new Date(now.getTime() - STALE_CLAIM_MS) } },
      data: { status: 'Unknown', lastError: 'WORKER_STOPPED_WHILE_SENDING' },
    });
    await sms.updateMany({ where: { status: 'Pending', expiresAt: { lte: now } }, data: { status: 'Expired' } });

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
          data: { status: 'Accepted', acceptedAt: new Date(), providerMessageId: outcome.providerMessageId, lastError: null },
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
          ...(retry ? { nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MS[attempt - 1]!) } : {}),
        },
      });
      if (retry) result.retrying += 1;
      else if (status === 'Unknown') result.unknown += 1;
      else result.failed += 1;
      console.warn(`[SmsSender] ${row.id} to ${maskPhone(row.phone)}: ${outcome.error}, now ${status} (attempt ${attempt})`);
    }
    return result;
  }
}
