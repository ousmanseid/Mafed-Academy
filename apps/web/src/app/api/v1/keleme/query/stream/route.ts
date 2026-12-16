import { headers } from 'next/headers';
import { getBackendApiBaseUrl } from '@/lib/server/api-proxy';

/**
 * Streaming Server-Sent Events (SSE) BFF proxy to `/keleme/query/stream`.
 * Preserves cookies/Authorization headers while streaming upstream events immediately without buffering.
 */
export async function POST(request: Request) {
  const targetUrl = `${getBackendApiBaseUrl()}/keleme/query/stream`;
  const outboundHeaders = new Headers({
    'content-type': 'application/json',
    accept: 'text/event-stream',
  });

  let cookie = request.headers.get('cookie');
  let authorization = request.headers.get('authorization');
  let csrf = request.headers.get('x-csrf-token');

  try {
    const reqHeaders = headers();
    if (!cookie) cookie = reqHeaders.get('cookie');
    if (!authorization) authorization = reqHeaders.get('authorization');
    if (!csrf) csrf = reqHeaders.get('x-csrf-token');
  } catch {
    // Invoked outside Next request context (e.g. unit tests)
  }

  if (cookie) outboundHeaders.set('cookie', cookie);
  if (authorization) outboundHeaders.set('authorization', authorization);
  if (csrf) outboundHeaders.set('x-csrf-token', csrf);

  const body = await request.text();

  try {
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: outboundHeaders,
      body,
      cache: 'no-store',
      // Closing the chat or pressing Stop cancels the backend generation too.
      signal: request.signal ? AbortSignal.any([request.signal, AbortSignal.timeout(95_000)]) : AbortSignal.timeout(95_000),
    });

    if (!upstream.ok || !upstream.body) {
      const text = await upstream.text().catch(() => '');
      return new Response(
        text || JSON.stringify({ message: 'Keleme streaming endpoint unavailable.' }),
        {
          status: upstream.status || 503,
          headers: {
            'content-type': upstream.headers.get('content-type') || 'application/json',
            'cache-control': 'no-store',
          },
        },
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        // Tell proxies (nginx etc.) not to buffer: each chunk must reach the browser as it is written.
        'x-accel-buffering': 'no',
      },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        code: 'BACKEND_UNAVAILABLE',
        message: err?.message || 'Unable to reach Keleme AI backend stream.',
      }),
      {
        status: 503,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      },
    );
  }
}
