/**
 * MAFED Academy SMIS — SMS Ethiopia (https://smsethiopia.com/#/landing/docs/api-v2).
 *
 * The API key belongs to one campaign, and the campaign decides the sender name and the package. Nothing in a request can
 * change them, so SMS_SENDER_ID is not used here. Errors are stored as codes, never as the provider's own text.
 */

import type { SmsSendOutcome } from './sms-sender.worker.js';

const HOSTS = ['smsethiopia.com', 'www.smsethiopia.com'];
const SEND_URL = 'https://smsethiopia.com/api/v2/sms/send';

/** Account problems: nothing went out, and it works again once the school has solved them. */
const ACCOUNT_CODES = new Set(['10002', '10005', '10006']);

/** Recognised by its address, so that SMS_PROVIDER may keep its old value. */
export function usesSmsEthiopia(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.SMS_PROVIDER?.trim() === 'smsethiopia') return true;
  try {
    return HOSTS.includes(new URL(env.SMS_GATEWAY_URL?.trim() ?? '').hostname);
  } catch {
    return false;
  }
}

/** Mistakes that would make every message fail. Never contains a value. */
export function smsEthiopiaProblems(env: NodeJS.ProcessEnv): string[] {
  const problems: string[] = [];
  const url = env.SMS_GATEWAY_URL?.trim();
  if (url && !['localhost', '127.0.0.1'].includes(hostOf(url)) && url !== SEND_URL) problems.push(`SMS_GATEWAY_URL must be ${SEND_URL}`);
  const key = env.SMS_API_KEY?.trim();
  if (key && !/^[A-Z0-9]{40}$/.test(key)) problems.push('SMS_API_KEY is not a complete SMS Ethiopia key (40 capital letters and digits)');
  return problems;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

const request = (url: string, timeoutMs: number, init: RequestInit = {}) =>
  fetch(url, {
    ...init,
    redirect: 'manual', // never carry the key to another address
    headers: { 'content-type': 'application/json', KEY: process.env.SMS_API_KEY!.trim() },
    signal: AbortSignal.timeout(timeoutMs),
  });

/** Throws when there is no answer; the caller decides whether the message may have gone out. */
export async function sendViaSmsEthiopia(message: { phone: string; body: string }, timeoutMs: number): Promise<SmsSendOutcome> {
  // They reach 2519… only. Numbers that start with 07 belong to another network.
  if (!message.phone.startsWith('+2519')) return { kind: 'failed', error: 'NUMBER_NOT_SUPPORTED' };
  const res = await request(process.env.SMS_GATEWAY_URL!.trim(), timeoutMs, {
    method: 'POST',
    body: JSON.stringify({ msisdn: message.phone.slice(1), text: message.body }),
  });
  const body: any = await res.json().catch(() => null);
  if (res.status === 200) {
    if (body?.sent === true) return { kind: 'accepted', providerMessageId: typeof body.id === 'string' ? body.id.slice(0, 120) : null };
    if (body?.sent === false) return { kind: 'failed', error: 'PROVIDER_REFUSED' };
    return { kind: 'unknown', error: 'UNEXPECTED_ANSWER' };
  }
  if (res.status === 400) {
    const code = /Error Code\s*::\s*(\d{5})/.exec(String(body?.error_message ?? ''))?.[1];
    if (!code) return { kind: 'failed', error: 'HTTP_400' };
    return { kind: ACCOUNT_CODES.has(code) ? 'retry' : 'failed', error: `PROVIDER_${code}` };
  }
  const error = `HTTP_${res.status}`;
  // 401: the key is wrong or switched off.
  if ([401, 429, 503].includes(res.status)) return { kind: 'retry', error };
  return { kind: res.status >= 500 || res.status === 408 ? 'unknown' : 'failed', error };
}

export type SmsDelivery = 'delivered' | 'undelivered' | 'waiting' | 'not-found' | 'no-answer';

/** What happened to a message after it was accepted. Reads only. */
export async function readSmsEthiopiaDelivery(providerMessageId: string, timeoutMs = 10_000): Promise<SmsDelivery> {
  try {
    const url = process.env.SMS_GATEWAY_URL!.trim().replace(/\/send\/?$/, `/${encodeURIComponent(providerMessageId)}`);
    const res = await request(url, timeoutMs);
    const body: any = await res.json().catch(() => null);
    if (res.status === 404) return 'not-found';
    if (res.status !== 200) return 'no-answer';
    if (body?.status === 'DELIVERED') return 'delivered';
    if (body?.status === 'UNDELIVERED') return 'undelivered';
    return 'waiting';
  } catch {
    return 'no-answer';
  }
}
