import { beforeEach, describe, expect, it, vi } from 'vitest';

let incoming = new Headers();
vi.mock('next/headers', () => ({
  headers: () => incoming,
  cookies: () => ({ has: (name: string) => (incoming.get('cookie') ?? '').includes(`${name}=`) }),
}));
import { readFirstAnswers } from '../src/lib/server/first-answers';

const USER = { id: 'u1', actorCode: 'ACT-03' };
const asked: Array<{ path: string; headers: Record<string, string> }> = [];
let session: any;
let refused: string[] = [];

const open = (path: string | null, extra: Record<string, string> = {}) => {
  incoming = new Headers({ accept: 'text/html', cookie: 'mafed_session=abc', 'user-agent': 'Chrome Mobile', 'x-forwarded-for': '9.9.9.9, 196.1.2.3', ...extra });
  if (path) incoming.set('x-mafed-first-path', path);
  return readFirstAnswers();
};

beforeEach(() => {
  asked.length = 0;
  refused = [];
  session = { user: USER };
  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    const path = String(url).split('/api/v1')[1]!;
    asked.push({ path, headers: init.headers });
    if (refused.includes(path)) return { ok: false, status: 403, json: async () => ({ error: 'no' }) };
    return { ok: session !== null, status: session ? 200 : 401, json: async () => (path === '/auth/me' ? session : { path }) };
  }) as any;
});

describe('what the server sends with a home page', () => {
  it('sends the session and the first figures, read with the visitor\'s own cookie and address', async () => {
    const first = await open('/director');
    expect(first?.session).toEqual({ user: USER });
    expect(Object.keys(first!.answers)).toContain('/api/v1/director/overview');
    expect(first!.phone).toBe(true);
    for (const a of asked) expect(a.headers).toMatchObject({ cookie: 'mafed_session=abc', 'x-forwarded-for': '196.1.2.3' });
  });

  it('leaves out what this person may not read', async () => {
    refused = ['/director/overview'];
    expect(Object.keys((await open('/director'))!.answers)).not.toContain('/api/v1/director/overview');
  });

  it('sends nothing without a valid session, or while a password must be changed', async () => {
    expect(await open('/director', { cookie: 'other=1' })).toBeNull();
    expect(asked).toHaveLength(0);
    session = null;
    expect(await open('/director')).toBeNull();
    session = { user: { ...USER, mustChangePassword: true } };
    expect(await open('/director')).toBeNull();
  });

  it('asks nothing for other pages or for moves inside the console', async () => {
    expect(await open(null)).toBeNull();
    expect(await open('/director/appeals')).toBeNull();
    expect(await open('/director', { accept: '*/*' })).toBeNull();
    expect(asked).toHaveLength(0);
  });
});
