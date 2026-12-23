// @vitest-environment node
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxyApiResponse } from '@/lib/server/api-proxy';
import { POST as lookupPOST } from '@/app/api/v1/public/vacancies/track/lookup/route';

/**
 * Route handlers are not compressed by Next.js, so the API proxy gzips large text payloads
 * itself when the browser accepts it, and leaves everything else untouched.
 */
describe('proxyApiResponse compression', () => {
  const largeJson = JSON.stringify({
    students: Array.from({ length: 200 }, (_, i) => ({ id: `s-${i}`, name: `Student ${i}`, status: 'Active' })),
  });

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body = String(url).endsWith('/small') ? '{"ok":true}' : largeJson;
        return new Response(body, {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8', 'set-cookie': 'a=b; Path=/' },
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const request = (acceptEncoding?: string) =>
    new Request('http://localhost/api/v1/x', {
      headers: acceptEncoding ? { 'accept-encoding': acceptEncoding } : {},
    });

  it('gzips large JSON when the client accepts gzip, preserving the exact body and cookies', async () => {
    const res = await proxyApiResponse('/large', {}, request('gzip, deflate, br'));

    expect(res.headers.get('content-encoding')).toBe('gzip');
    expect(res.headers.get('vary')).toBe('Accept-Encoding');
    expect(res.headers.get('set-cookie')).toContain('a=b');
    const compressed = Buffer.from(await res.arrayBuffer());
    expect(compressed.length).toBeLessThan(largeJson.length / 4);
    expect(gunzipSync(compressed).toString('utf8')).toBe(largeJson);
  });

  it('sends the body uncompressed when gzip is not accepted', async () => {
    for (const encoding of [undefined, 'br', 'gzip;q=0']) {
      const res = await proxyApiResponse('/large', {}, request(encoding));
      expect(res.headers.get('content-encoding')).toBeNull();
      expect(await res.text()).toBe(largeJson);
    }
  });

  it('does not compress small bodies', async () => {
    const res = await proxyApiResponse('/small', {}, request('gzip'));
    expect(res.headers.get('content-encoding')).toBeNull();
    expect(await res.text()).toBe('{"ok":true}');
  });

  it('automatically forwards incoming JSON body and content-type on POST when init.body is omitted', async () => {
    const req = new Request('http://localhost/api/v1/public/contact', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Abebe', email: 'abebe@example.com' }),
    });
    const res = await proxyApiResponse('/public/contact', { method: 'POST' }, req);
    expect(res.status).toBe(200);
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const lastCall = fetchMock.mock.calls.at(-1)!;
    const forwardedInit = lastCall[1] as RequestInit;
    expect(forwardedInit.body).toBe('{"name":"Abebe","email":"abebe@example.com"}');
    expect((forwardedInit.headers as Headers).get('content-type')).toBe('application/json');
  });

  it('preserves content-type on POST when init.body is passed explicitly without init.headers', async () => {
    const payload = JSON.stringify({
      email: 'applicant@example.com',
      applicationCode: 'REC-2026-0001',
    });
    const req = new Request('http://localhost/api/v1/public/vacancies/track/lookup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
    });
    const res = await lookupPOST(req);
    expect(res.status).toBe(200);
    const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const forwardedInit = fetchMock.mock.calls.at(-1)![1] as RequestInit;
    expect(forwardedInit.body).toBe(payload);
    expect((forwardedInit.headers as Headers).get('content-type')).toBe('application/json');

    // Also test proxyApiResponse directly with init.body present and no headers on init or incoming req
    const bareReq = new Request('http://localhost/api/v1/test', { method: 'POST' });
    await proxyApiResponse('/public/vacancies/track/lookup', { method: 'POST', body: payload }, bareReq);
    const bareInit = fetchMock.mock.calls.at(-1)![1] as RequestInit;
    expect((bareInit.headers as Headers).get('content-type')).toBe('application/json');
  });

  it('forwards 204 No Content responses cleanly with null body instead of failing with 503', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    const req = new Request('http://localhost/api/v1/observability/web-vitals', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'LCP', value: 420, page: '/registrar' }),
    });
    const res = await proxyApiResponse('/observability/web-vitals', { method: 'POST' }, req);
    expect(res.status).toBe(204);
  });
});
