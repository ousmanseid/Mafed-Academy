import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { forwardedClientIp } from './client-ip';

const gzipAsync = promisify(gzip);

/**
 * Next.js does not compress App Router route-handler responses, so every proxied JSON payload
 * used to reach the browser uncompressed (the registrar roster alone is ~1 MB). Text bodies above
 * this size are gzip-encoded when the browser accepts it; JSON typically shrinks 8-15x.
 */
const MIN_COMPRESSIBLE_BYTES = 1024;

function isCompressibleContentType(contentType: string): boolean {
  return /^(application\/(json|problem\+json|javascript)|text\/)/i.test(contentType.trim());
}

function acceptsGzip(acceptEncoding: string | null): boolean {
  if (!acceptEncoding) return false;
  return acceptEncoding.split(',').some((part) => {
    const [coding, ...params] = part.trim().toLowerCase().split(';');
    if (coding !== 'gzip' && coding !== '*') return false;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  });
}

const DEFAULT_API_BASE = 'http://localhost:4000/api/v1';

export function getBackendApiBaseUrl(): string {
  return (process.env.API_BASE_URL || DEFAULT_API_BASE).replace(/\/$/, '');
}

export async function proxyApiResponse(
  backendPath: string,
  init: RequestInit = {},
  incomingRequest?: Request,
): Promise<NextResponse> {
  const targetUrl = `${getBackendApiBaseUrl()}${backendPath.startsWith('/') ? backendPath : `/${backendPath}`}`;

  const outboundHeaders = new Headers(init.headers);

  let incomingCookie: string | null = incomingRequest?.headers.get('cookie') ?? null;
  if (!incomingCookie && typeof (incomingRequest as any)?.cookies?.getAll === 'function') {
    const cookiePairs = (incomingRequest as any).cookies
      .getAll()
      .map((c: { name: string; value: string }) => `${c.name}=${c.value}`);
    if (cookiePairs.length > 0) incomingCookie = cookiePairs.join('; ');
  }
  let incomingAuth: string | null = incomingRequest?.headers.get('authorization') ?? null;
  let incomingChildId: string | null = incomingRequest?.headers.get('x-child-student-id') ?? null;
  let incomingCsrf: string | null = incomingRequest?.headers.get('x-csrf-token') ?? null;
  let incomingIdempotency: string | null = incomingRequest?.headers.get('x-idempotency-key') ?? null;
  let incomingUa: string | null = incomingRequest?.headers.get('user-agent') ?? null;
  let incomingForwardedFor: string | null =
    incomingRequest?.headers.get('x-forwarded-for') ?? null;
  let incomingAcceptEncoding: string | null =
    incomingRequest?.headers.get('accept-encoding') ?? null;
  let incomingContentType: string | null =
    incomingRequest?.headers.get('content-type') ?? null;

  try {
    const reqHeaders = headers();
    if (!incomingCookie) incomingCookie = reqHeaders.get('cookie');
    if (!incomingAuth) incomingAuth = reqHeaders.get('authorization');
    if (!incomingChildId) incomingChildId = reqHeaders.get('x-child-student-id');
    if (!incomingCsrf) incomingCsrf = reqHeaders.get('x-csrf-token');
    if (!incomingIdempotency) incomingIdempotency = reqHeaders.get('x-idempotency-key');
    if (!incomingUa) incomingUa = reqHeaders.get('user-agent');
    if (!incomingForwardedFor) incomingForwardedFor = reqHeaders.get('x-forwarded-for');
    if (!incomingAcceptEncoding) incomingAcceptEncoding = reqHeaders.get('accept-encoding');
    if (!incomingContentType) incomingContentType = reqHeaders.get('content-type');
  } catch {
    // Invoked outside Next request context (e.g. unit test)
  }

  if (incomingCookie && !outboundHeaders.has('cookie')) {
    outboundHeaders.set('cookie', incomingCookie);
  }
  if (incomingAuth && !outboundHeaders.has('authorization')) {
    outboundHeaders.set('authorization', incomingAuth);
  }
  if (incomingChildId && !outboundHeaders.has('x-child-student-id')) {
    outboundHeaders.set('x-child-student-id', incomingChildId);
  }
  if (incomingCsrf && !outboundHeaders.has('x-csrf-token')) {
    outboundHeaders.set('x-csrf-token', incomingCsrf);
  }
  if (incomingIdempotency && !outboundHeaders.has('x-idempotency-key')) {
    outboundHeaders.set('x-idempotency-key', incomingIdempotency);
  }
  if (incomingUa && !outboundHeaders.has('user-agent')) {
    outboundHeaders.set('user-agent', incomingUa);
  }
  // "unknown" keeps the API from recording this server's own address as the visitor's.
  outboundHeaders.set('x-forwarded-for', forwardedClientIp(incomingForwardedFor) ?? 'unknown');

  // Strip any client-supplied actor spoofing headers
  outboundHeaders.delete('x-user-actor');
  outboundHeaders.delete('x-user-id');

  let outboundBody = init.body;
  // Route handlers omit init.method only for GET; never consume or forward a
  // body when proxying a GET request (some tests reuse a POST Request across handlers).
  const explicitMethod = init.method?.toUpperCase();
  if (
    outboundBody === undefined &&
    incomingRequest &&
    !incomingRequest.bodyUsed &&
    explicitMethod !== undefined &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(explicitMethod)
  ) {
    try {
      const readable =
        typeof incomingRequest.clone === 'function' ? incomingRequest.clone() : incomingRequest;
      const rawReqBody = await readable.text();
      if (rawReqBody.length > 0) {
        outboundBody = rawReqBody;
        if (!outboundHeaders.has('content-type')) {
          outboundHeaders.set(
            'content-type',
            incomingRequest.headers.get('content-type') || 'application/json',
          );
        }
      }
    } catch {
      // Ignore if incoming request body stream was already consumed or unreadable.
    }
  }

  if (outboundBody !== undefined && !outboundHeaders.has('content-type')) {
    if (incomingContentType) {
      outboundHeaders.set('content-type', incomingContentType);
    } else if (typeof outboundBody === 'string') {
      outboundHeaders.set('content-type', 'application/json');
    }
  }

  try {
    const upstream = await fetch(targetUrl, {
      ...init,
      ...(outboundBody !== undefined ? { body: outboundBody } : {}),
      headers: outboundHeaders,
      cache: 'no-store',
      signal: init.signal ?? AbortSignal.timeout(45_000),
    });

    const contentType = upstream.headers.get('content-type') || 'application/json';
    const rawBody = await upstream.text();

    const responseHeaders: Record<string, string> = {
      'content-type': contentType,
      'cache-control': 'no-store',
      vary: 'Accept-Encoding',
    };
    // Exact totals of bounded (paged) list endpoints.
    const totalCount = upstream.headers.get('x-total-count');
    if (totalCount) responseHeaders['x-total-count'] = totalCount;
    const isNullBodyStatus = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
    let body: BodyInit | null = isNullBodyStatus ? null : rawBody;
    if (
      !isNullBodyStatus &&
      rawBody.length >= MIN_COMPRESSIBLE_BYTES &&
      isCompressibleContentType(contentType) &&
      acceptsGzip(incomingAcceptEncoding)
    ) {
      body = await gzipAsync(Buffer.from(rawBody, 'utf8'));
      responseHeaders['content-encoding'] = 'gzip';
    }
    if (isNullBodyStatus) delete responseHeaders['content-type'];

    const response = new NextResponse(body, {
      status: upstream.status,
      headers: responseHeaders,
    });

    const setCookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : upstream.headers.get('set-cookie')
          ? [upstream.headers.get('set-cookie')!]
          : [];

    for (const cookieStr of setCookies) {
      response.headers.append('set-cookie', cookieStr);
    }

    return response;
  } catch (error: any) {
    const isTimeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return NextResponse.json(
      {
        success: false,
        code: isTimeout ? 'BACKEND_TIMEOUT' : 'BACKEND_UNAVAILABLE',
        error: isTimeout
          ? 'Backend API request timed out. Please retry shortly.'
          : 'Backend API server is unavailable. Please ensure @mafed/api is running.',
        detail: error?.message || (isTimeout ? 'Request timed out' : 'Connection refused'),
      },
      { status: isTimeout ? 504 : 503 },
    );
  }
}
