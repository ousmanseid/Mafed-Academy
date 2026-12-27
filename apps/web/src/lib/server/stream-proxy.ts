import { headers } from 'next/headers';
import { getBackendApiBaseUrl } from './api-proxy';
import { forwardedClientIp } from './client-ip';

/**
 * Proxies streaming / binary responses (PDFs, images, SSE event streams) from the NestJS API
 * without converting the body through .text() or buffering JSON.
 */
export async function proxyStreamResponse(
  backendPath: string,
  incomingRequest?: Request,
  extraHeaders?: Record<string, string>,
): Promise<Response> {
  const targetUrl = `${getBackendApiBaseUrl()}${backendPath.startsWith('/') ? backendPath : `/${backendPath}`}`;
  const outboundHeaders = new Headers();

  let incomingCookie: string | null = incomingRequest?.headers.get('cookie') ?? null;
  if (!incomingCookie && typeof (incomingRequest as any)?.cookies?.getAll === 'function') {
    const cookiePairs = (incomingRequest as any).cookies
      .getAll()
      .map((c: { name: string; value: string }) => `${c.name}=${c.value}`);
    if (cookiePairs.length > 0) incomingCookie = cookiePairs.join('; ');
  }

  let incomingAuth = incomingRequest?.headers.get('authorization') ?? null;
  let incomingUa = incomingRequest?.headers.get('user-agent') ?? null;
  let incomingForwardedFor = incomingRequest?.headers.get('x-forwarded-for') ?? null;

  try {
    const reqHeaders = headers();
    if (!incomingCookie) incomingCookie = reqHeaders.get('cookie');
    if (!incomingAuth) incomingAuth = reqHeaders.get('authorization');
    if (!incomingUa) incomingUa = reqHeaders.get('user-agent');
    if (!incomingForwardedFor) incomingForwardedFor = reqHeaders.get('x-forwarded-for');
  } catch {
    // Request context unavailable outside RSC/Route Handler
  }

  if (incomingCookie) outboundHeaders.set('cookie', incomingCookie);
  if (incomingAuth) outboundHeaders.set('authorization', incomingAuth);
  if (incomingUa) outboundHeaders.set('user-agent', incomingUa);
  // "unknown" keeps the API from recording this server's own address as the visitor's.
  outboundHeaders.set('x-forwarded-for', forwardedClientIp(incomingForwardedFor) ?? 'unknown');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      outboundHeaders.set(k, v);
    }
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: outboundHeaders,
      cache: 'no-store',
      signal: backendPath.includes('/realtime/stream')
        ? incomingRequest?.signal
        : AbortSignal.timeout(45_000),
    });

    const responseHeaders = new Headers();
    const passthrough = [
      'content-type',
      'content-disposition',
      'content-length',
      'cache-control',
      'connection',
      'x-accel-buffering',
    ];
    for (const headerName of passthrough) {
      const value = upstream.headers.get(headerName);
      if (value) responseHeaders.set(headerName, value);
    }

    const setCookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : upstream.headers.get('set-cookie')
          ? [upstream.headers.get('set-cookie')!]
          : [];
    for (const cookieStr of setCookies) {
      responseHeaders.append('set-cookie', cookieStr);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return new Response(
      JSON.stringify({
        error: 'Backend API server is unavailable. Please ensure @mafed/api is running.',
        code: 'BACKEND_UNAVAILABLE',
      }),
      { status: 502, headers: { 'content-type': 'application/json' } },
    );
  }
}
