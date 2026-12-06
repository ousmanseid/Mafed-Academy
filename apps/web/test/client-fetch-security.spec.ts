import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installCsrfFetchInterceptor, readCsrfCookie } from '../src/lib/client-fetch-security';

describe('client-fetch-security CSRF wrapper', () => {
  beforeEach(() => {
    const win = window as Window & {
      __mafedFetchWrapped?: boolean;
      __mafedOriginalFetch?: typeof fetch;
    };
    delete win.__mafedFetchWrapped;
    delete win.__mafedOriginalFetch;
    document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('fetches CSRF token before same-origin POST when cookie is absent and attaches x-csrf-token header', async () => {
    const baseFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/v1/auth/csrf') {
        document.cookie = 'XSRF-TOKEN=fresh_csrf_abc; path=/';
        return new Response(JSON.stringify({ csrfToken: 'fresh_csrf_abc' }), { status: 200 });
      }
      const headers = new Headers(init?.headers);
      return new Response(
        JSON.stringify({ seenToken: headers.get('x-csrf-token'), method: init?.method }),
        { status: 200 },
      );
    });

    window.fetch = baseFetch as unknown as typeof fetch;
    installCsrfFetchInterceptor();

    const res = await window.fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin', password: 'secret' }),
    });
    const body = await res.json();

    expect(baseFetch).toHaveBeenCalledTimes(2);
    expect(readCsrfCookie()).toBe('fresh_csrf_abc');
    expect(body).toEqual({ seenToken: 'fresh_csrf_abc', method: 'POST' });
  });

  it('does not attach CSRF headers to cross-origin URLs', async () => {
    document.cookie = 'XSRF-TOKEN=secret_token; path=/';
    const baseFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      return new Response(JSON.stringify({ csrf: headers.get('x-csrf-token') }), { status: 200 });
    });

    window.fetch = baseFetch as unknown as typeof fetch;
    installCsrfFetchInterceptor();

    const res = await window.fetch('https://example.org/hook', { method: 'POST' });
    const body = await res.json();

    expect(baseFetch).toHaveBeenCalledTimes(1);
    expect(body).toEqual({ csrf: null });
  });
});
