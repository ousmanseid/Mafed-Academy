import type { PrismaService } from '../database/prisma.service.js';

/** Also read by the worker (sms-outbox.ts), which sends nothing while it is off. A missing row means off. */
export const SMS_SWITCH_KEY = 'sms.enabled';
const WORKER_HEARTBEAT_KEY = 'email.worker.heartbeat';
/** The worker reports every 30 seconds. */
const WORKER_ONLINE_MS = 3 * 60_000;

export type SmsState = 'NOT_SET_UP' | 'OFF' | 'ON';

export interface SmsStatus {
  state: SmsState;
  enabled: boolean;
  workerOnline: boolean;
  /** What is missing, by setting name. Never a value. */
  problems: string[];
  senderId: string | null;
}

/** SMS as the worker sees it: the worker sends, so its own settings count and not those of the API. */
export async function readSmsStatus(prisma: Pick<PrismaService, 'systemConfig'>): Promise<SmsStatus> {
  const rows = await prisma.systemConfig.findMany({
    where: { key: { in: [SMS_SWITCH_KEY, WORKER_HEARTBEAT_KEY] } },
    select: { key: true, valueJson: true },
    take: 2,
  });
  const value = (key: string) => (rows.find((r) => r.key === key)?.valueJson ?? null) as any;
  const enabled = value(SMS_SWITCH_KEY)?.enabled === true;
  const beat = value(WORKER_HEARTBEAT_KEY);
  const beatAt = Date.parse(beat?.lastBeatAt ?? '');
  const workerOnline = Number.isFinite(beatAt) && Date.now() - beatAt < WORKER_ONLINE_MS;
  const problems: string[] = Array.isArray(beat?.sms?.problems)
    ? beat.sms.problems.map(String)
    : ['The background worker has not reported its SMS settings yet'];
  return {
    state: problems.length > 0 ? 'NOT_SET_UP' : enabled ? 'ON' : 'OFF',
    enabled,
    workerOnline,
    problems,
    senderId: typeof beat?.sms?.senderId === 'string' ? beat.sms.senderId : null,
  };
}
