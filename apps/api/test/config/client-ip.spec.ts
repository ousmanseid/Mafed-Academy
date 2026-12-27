import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ExpressAdapter } from '@nestjs/platform-express';
import { describe, expect, it } from 'vitest';
import { clientIpMiddleware, normalizeIp } from '../../src/config/client-ip.js';

describe('normalizeIp', () => {
  it.each([
    ['196.188.1.20', '196.188.1.20'],
    ['::ffff:196.188.1.20', '196.188.1.20'],
    ['::ffff:c4bc:114', '196.188.1.20'],
    ['196.188.1.20:51422', '196.188.1.20'],
    ['[2001:DB8:0:0::1]:443', '2001:db8::1'],
    ['fe80::1%eth0', 'fe80::1'],
    ['::1', '::1'],
  ])('%s -> %s', (input, expected) => expect(normalizeIp(input)).toBe(expected));

  it.each(['1', '51422', 'unknown', 'local', '', '999.1.1.1', '1.2.3', 'c1a5b3de-0000-4000-8000-000000000000', null, undefined, 7])(
    'treats %s as not available',
    (input) => expect(normalizeIp(input)).toBeNull(),
  );
});

describe('client address behind proxies', () => {
  const ask = async (trust: string | boolean, forwarded?: string) => {
    const app = new ExpressAdapter().getInstance();
    app.set('trust proxy', trust);
    app.use(clientIpMiddleware);
    app.get('/', (req: any, res: any) => void res.json({ ip: req.ip ?? null }));
    const server = createServer(app).listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, {
        headers: forwarded ? { 'x-forwarded-for': forwarded } : {},
      });
      return ((await res.json()) as { ip: string | null }).ip;
    } finally {
      server.close();
    }
  };

  it('uses the address a trusted proxy reports and ignores invented entries to its left', async () => {
    expect(await ask('loopback', '196.188.1.20')).toBe('196.188.1.20');
    expect(await ask('loopback', '8.8.8.8, 196.188.1.20')).toBe('196.188.1.20');
    expect(await ask('loopback', '2001:db8::7')).toBe('2001:db8::7');
  });

  it('ignores the header when the sender is not a trusted proxy', async () => {
    expect(await ask(false, '196.188.1.20')).toBe('127.0.0.1');
  });

  it('has no address when a proxy reports something that is not one', async () => {
    expect(await ask('loopback', '12345')).toBeNull();
  });
});
