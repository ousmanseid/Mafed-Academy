/**
 * Real-PostgreSQL test of the newsletter: subscribe, confirm, unsubscribe, duplicates and failures.
 *
 * Opt-in and isolated, like enrollment-integrity.db.spec.ts: runs ONLY when MAFED_TEST_DATABASE_URL points at a
 * localhost database with all migrations applied. The mailer is a stand-in, so no email is ever sent.
 *
 *   MAFED_TEST_DATABASE_URL=postgresql://user:pw@localhost:55432/mafed_test npx vitest run test/integration/newsletter
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterService } from '../../src/communications/newsletter.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';

const TEST_URL = process.env.MAFED_TEST_DATABASE_URL || '';
const isIsolatedLocalDb = /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1)(:\d+)?\//.test(TEST_URL);

describe.skipIf(!isIsolatedLocalDb)('newsletter subscriptions (isolated test DB)', () => {
  let prisma: PrismaService;
  let service: NewsletterService;
  const tag = randomUUID().slice(0, 8);
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const mailer = {
    sendNewsletterRequestEmail: vi.fn(),
    sendNewsletterOfficeNotification: vi.fn().mockResolvedValue({ sent: true }),
    getOfficialEmail: () => 'office@example.com',
  };
  const tokenIn = (url: string) => new URL(url).searchParams.get('token')!;
  const lastEmail = () => mailer.sendNewsletterRequestEmail.mock.lastCall![0];

  beforeAll(async () => {
    prisma = new PrismaService({ get: (k: string) => (k === 'DATABASE_URL' ? TEST_URL : undefined) } as any);
    await prisma.$connect();
    service = new NewsletterService(prisma, audit as any, { get: () => 'test-secret-of-at-least-32-characters' } as any, mailer as any);
  });
  beforeEach(() => {
    mailer.sendNewsletterRequestEmail.mockReset().mockResolvedValue({ sent: true });
  });
  afterAll(async () => {
    await prisma?.newsletterSubscription.deleteMany({ where: { email: { contains: tag } } });
    await prisma?.$disconnect();
  });

  it('saves, confirms once, keeps the same answer for a subscribed address, and unsubscribes', async () => {
    const email = `reader-${tag}@example.com`;
    const find = () => prisma.newsletterSubscription.findUniqueOrThrow({ where: { email } });

    const first = await service.subscribe({ email: `  Reader-${tag}@Example.COM `, consent: true });
    const { confirmUrl, unsubscribeUrl } = lastEmail();
    let row = await find();
    expect(row.status).toBe('Pending');
    expect(row.consentAt).not.toBeNull();
    expect(JSON.stringify(row)).not.toContain(tokenIn(confirmUrl));
    expect(JSON.stringify(row)).not.toContain(tokenIn(unsubscribeUrl));

    await expect(service.confirm('not-the-right-token-123')).rejects.toMatchObject({ httpStatus: 400 });
    await service.confirm(tokenIn(confirmUrl));
    await service.confirm(tokenIn(confirmUrl)); // a second click is harmless
    expect((await find()).status).toBe('Active');
    expect(mailer.sendNewsletterOfficeNotification).toHaveBeenCalledTimes(1);

    // Already subscribed: same answer on the website; the email carries no confirmation link.
    await prisma.newsletterSubscription.update({ where: { email }, data: { lastEmailAt: null } });
    expect(await service.subscribe({ email, consent: true })).toEqual(first);
    expect(lastEmail().confirmUrl).toBeNull();
    expect((await find()).status).toBe('Active');

    await service.unsubscribe(tokenIn(unsubscribeUrl));
    row = await find();
    expect(row.status).toBe('Unsubscribed');
    await expect(service.confirm(tokenIn(confirmUrl))).rejects.toMatchObject({ httpStatus: 400 });
  });

  it('keeps one row and sends one email when the same address arrives many times at once', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        service.subscribe({ email: i % 2 ? `RACE-${tag}@example.com` : `race-${tag}@example.com`, consent: true }),
      ),
    );
    expect(results.every((r) => r.success)).toBe(true);
    expect(await prisma.newsletterSubscription.count({ where: { email: `race-${tag}@example.com` } })).toBe(1);
    expect(mailer.sendNewsletterRequestEmail).toHaveBeenCalledTimes(1);
    await expect(
      prisma.newsletterSubscription.create({ data: { email: `RACE-${tag}@example.com` } }),
    ).rejects.toThrow();
  });

  it('reports a failed email, lets the visitor retry at once, and refuses an expired link', async () => {
    const email = `fail-${tag}@example.com`;
    mailer.sendNewsletterRequestEmail.mockResolvedValueOnce({ sent: false, status: 'SEND_FAILED' });
    await expect(service.subscribe({ email, consent: true })).rejects.toMatchObject({ status: 503 });
    expect((await prisma.newsletterSubscription.findUniqueOrThrow({ where: { email } })).status).toBe('Pending');

    await service.subscribe({ email, consent: true });
    await prisma.newsletterSubscription.update({ where: { email }, data: { confirmExpiresAt: new Date(0) } });
    await expect(service.confirm(tokenIn(lastEmail().confirmUrl))).rejects.toMatchObject({ httpStatus: 400 });
  });

  it('refuses a bad address and a request without consent', async () => {
    for (const email of ['', 'x', 'a@b', 'a b@example.com', 'a@example..com', 'a@example.com\nbcc:x@y.com']) {
      await expect(service.subscribe({ email, consent: true })).rejects.toMatchObject({ httpStatus: 400 });
    }
    await expect(service.subscribe({ email: `no-${tag}@example.com` })).rejects.toMatchObject({ httpStatus: 400 });
    expect(await prisma.newsletterSubscription.count({ where: { email: `no-${tag}@example.com` } })).toBe(0);
  });
});
