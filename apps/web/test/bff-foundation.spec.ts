import { describe, it, expect, vi, afterEach } from 'vitest';
import { extractApiError } from '../src/lib/api-error';
import { GET as getEmployees } from '../src/app/api/v1/hr/employees/route';
import { POST as postKeleme } from '../src/app/api/v1/keleme/query/route';
import { GET as getMarks } from '../src/app/api/v1/teacher/marks/route';

vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));

describe('Stage 0 BFF & Error Envelope Foundation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('unwraps NestJS SmisExceptionFilter { error: { message } } envelope cleanly', async () => {
    const res = new Response(
      JSON.stringify({
        error: {
          code: 'ERR_03',
          subCode: 'ACTOR_FORBIDDEN',
          message: 'Department Head approval required.',
        },
      }),
      { status: 403, headers: { 'content-type': 'application/json' } },
    );

    const msg = await extractApiError(res, 'Fallback error');
    expect(msg).toBe('Department Head approval required.');
  });

  it('forwards incoming session cookies on fixed Halid BFF routes', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const makeReq = (url: string, method = 'GET', body?: string) =>
      ({
        url,
        method,
        headers: {
          get: (key: string) => {
            if (key.toLowerCase() === 'cookie') return 'mafed_session=abc123';
            if (key.toLowerCase() === 'content-type') return 'application/json';
            return null;
          },
        },
        text: async () => body ?? '',
      }) as unknown as Request;

    await getEmployees(makeReq('http://localhost:3000/api/v1/hr/employees'));
    await getMarks(makeReq('http://localhost:3000/api/v1/teacher/marks'));
    await postKeleme(
      makeReq('http://localhost:3000/api/v1/keleme/query', 'POST', JSON.stringify({ prompt: 'test' })),
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const call of fetchMock.mock.calls as any[][]) {
      const headers: Headers = call[1].headers;
      expect(headers.get('cookie')).toBe('mafed_session=abc123');
    }
  });
});
