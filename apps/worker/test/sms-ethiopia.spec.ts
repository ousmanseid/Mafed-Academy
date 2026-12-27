import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkerPrisma } from '../src/db/prisma.js';
import { SmsSenderWorker, sendViaGateway } from '../src/workers/sms-sender.worker.js';
import { SMS_SWITCH_KEY, smsConfigProblems } from '../src/workers/sms-outbox.js';
import { readSmsEthiopiaDelivery, usesSmsEthiopia } from '../src/workers/sms-ethiopia.js';

/** Against a fake SMS Ethiopia on this computer, which answers as their documentation says. */
const KEY = 'TESTKEY0'.repeat(5);
const ID = '01JZX5M8Q3T5V0X8YW9RCB2K7D';
const requests: any[] = [];
let server: Server;
let answer: [number, unknown] = [200, {}];
const refusal = (code: string): [number, unknown] => [400, { error_message: `Something is wrong. Error Code :: ${code}` }];

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, key: req.headers.key, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
      const [status, json] = answer;
      res.writeHead(status, { 'content-type': 'application/json' }).end(typeof json === 'string' ? json : JSON.stringify(json));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  vi.stubEnv('SMS_PROVIDER', 'smsethiopia');
  vi.stubEnv('SMS_GATEWAY_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v2/sms/send`);
  vi.stubEnv('SMS_API_KEY', KEY);
  vi.stubEnv('SMS_SENDER_ID', '');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((r) => server.close(r));
});
beforeEach(() => {
  requests.length = 0;
});
const send = (phone = '+251911223344') => sendViaGateway({ phone, body: 'Hello' });

describe('SMS Ethiopia', () => {
  it('is recognised by its address, and names a wrong address or an incomplete key', () => {
    const env = { SMS_PROVIDER: 'ethiotelecom', SMS_GATEWAY_URL: 'https://smsethiopia.com/api/v2/sms/send', SMS_API_KEY: KEY } as any;
    expect(usesSmsEthiopia(env)).toBe(true);
    expect(smsConfigProblems(env)).toEqual([]);
    expect(smsConfigProblems({ ...env, SMS_GATEWAY_URL: 'https://smsethiopia.com/#/api-keys' })).toEqual(['SMS_GATEWAY_URL must be https://smsethiopia.com/api/v2/sms/send']);
    const [problem] = smsConfigProblems({ ...env, SMS_API_KEY: 'your new key' });
    expect(problem).toContain('SMS_API_KEY');
    expect(problem).not.toContain('your new key');
    expect(usesSmsEthiopia({ SMS_GATEWAY_URL: 'https://smsethiopia.com.example.test/send' } as any)).toBe(false);
  });

  it('sends in their format and keeps their message number', async () => {
    answer = [200, { sent: true, id: ID, description: 'Accepted for delivery', segments: 1, status: 'ACCEPTED' }];
    expect(await send()).toEqual({ kind: 'accepted', providerMessageId: ID });
    expect(requests).toEqual([{ method: 'POST', url: '/api/v2/sms/send', key: KEY, auth: undefined, body: { msisdn: '251911223344', text: 'Hello' } }]);
  });

  it('does not contact them for a 07 number', async () => {
    expect(await send('+251711223344')).toEqual({ kind: 'failed', error: 'NUMBER_NOT_SUPPORTED' });
    expect(requests).toHaveLength(0);
  });

  it('never takes a refusal for a success, and retries only what can be solved', async () => {
    const cases: Array<[[number, unknown], string, string]> = [
      [[200, { sent: false, description: 'no' }], 'failed', 'PROVIDER_REFUSED'],
      [[200, '<html>'], 'unknown', 'UNEXPECTED_ANSWER'],
      [refusal('10000'), 'failed', 'PROVIDER_10000'],
      [refusal('10007'), 'failed', 'PROVIDER_10007'],
      [refusal('10005'), 'retry', 'PROVIDER_10005'],
      [refusal('10006'), 'retry', 'PROVIDER_10006'],
      [[400, { msisdn: 'msisdn is mandatory' }], 'failed', 'HTTP_400'],
      [[401, {}], 'retry', 'HTTP_401'],
      [[429, {}], 'retry', 'HTTP_429'],
      [[500, {}], 'unknown', 'HTTP_500'],
      [[302, {}], 'failed', 'HTTP_302'],
    ];
    for (const [reply, kind, error] of cases) {
      answer = reply;
      expect(await send()).toEqual({ kind, error });
    }
  });

  it('reads whether a message arrived', async () => {
    for (const [status, body, expected] of [[200, { status: 'DELIVERED' }, 'delivered'], [200, { status: 'UNDELIVERED' }, 'undelivered'], [200, { status: 'SENT' }, 'waiting'], [404, {}, 'not-found'], [429, {}, 'no-answer']] as const) {
      answer = [status, body];
      expect(await readSmsEthiopiaDelivery(ID)).toBe(expected);
    }
    expect(requests[0]).toMatchObject({ method: 'GET', url: `/api/v2/sms/${ID}`, key: KEY });
  });
});

describe.skipIf(!process.env.MAFED_TEST_DATABASE_URL)('SMS Ethiopia delivery, on a real database', () => {
  let db: any;
  const row = (o: any = {}) =>
    db.smsMessage.create({
      data: { dedupeKey: randomUUID(), category: 'Finance', template: 'T', phone: '+251911223344', body: 'x', status: 'Accepted', providerMessageId: ID, acceptedAt: new Date(), nextAttemptAt: new Date(0), expiresAt: new Date(Date.now() + 3_600_000), ...o },
    });
  const read = (id: string) => db.smsMessage.findUnique({ where: { id } });
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', process.env.MAFED_TEST_DATABASE_URL!);
    db = await createWorkerPrisma();
  });
  afterAll(() => db?.$disconnect());
  beforeEach(() => db.smsMessage.deleteMany({}));

  it('records delivered and undelivered, and asks again later while it is on its way', async () => {
    const check = () => new SmsSenderWorker(db).checkDelivery();
    const message = await row();
    answer = [200, { status: 'SENT' }];
    expect(await check()).toBe(0);
    expect((await read(message.id)).nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 50_000);
    expect(await check()).toBe(0);
    expect(requests).toHaveLength(1); // not before the next check is due
    await db.smsMessage.update({ where: { id: message.id }, data: { nextAttemptAt: new Date(0) } });
    answer = [200, { status: 'DELIVERED' }];
    expect(await check()).toBe(1);
    expect(await read(message.id)).toMatchObject({ status: 'Delivered', deliveredAt: expect.any(Date) });
    const lost = await row();
    answer = [200, { status: 'UNDELIVERED' }];
    await check();
    expect(await read(lost.id)).toMatchObject({ status: 'Failed', lastError: 'UNDELIVERED' });
    requests.length = 0;
    await row({ acceptedAt: new Date(Date.now() - 49 * 3_600_000) });
    await row({ providerMessageId: null });
    await check();
    expect(requests).toHaveLength(0);
  });

  it('stops asking when they do not answer, and changes no message', async () => {
    const [a, b] = [await row(), await row()];
    answer = [429, {}];
    await new SmsSenderWorker(db).checkDelivery();
    expect(requests).toHaveLength(1);
    expect((await read(a.id)).status).toBe('Accepted');
    expect((await read(b.id)).status).toBe('Accepted');
  });

  it('goes from waiting to delivered with one send', async () => {
    const set = (enabled: boolean) => db.systemConfig.upsert({ where: { key: SMS_SWITCH_KEY }, create: { key: SMS_SWITCH_KEY, category: 'Sms', valueJson: { enabled } }, update: { valueJson: { enabled } } });
    const user = await db.$queryRaw`SELECT 1`; // the connection works
    expect(user).toHaveLength(1);
    // An unknown kind of key is always still true, so only the sending itself is tested here.
    const message = await row({ dedupeKey: `other:${randomUUID()}`, status: 'Pending', providerMessageId: null, acceptedAt: null });
    await set(false);
    await new SmsSenderWorker(db).sendDue();
    expect(requests).toHaveLength(0);
    await set(true);
    answer = [200, { sent: true, id: ID }];
    await new SmsSenderWorker(db).sendDue();
    await new SmsSenderWorker(db).sendDue();
    expect(requests.filter((r) => r.method === 'POST')).toHaveLength(1);
    expect(await read(message.id)).toMatchObject({ status: 'Accepted', providerMessageId: ID });
    await set(false);
  });
});
