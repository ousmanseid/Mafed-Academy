import { headers } from 'next/headers';
import { NextResponse } from 'next/server';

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
  let incomingUa: string | null = incomingRequest?.headers.get('user-agent') ?? null;
  let incomingForwardedFor: string | null =
    incomingRequest?.headers.get('x-forwarded-for') ?? null;

  try {
    const reqHeaders = headers();
    if (!incomingCookie) incomingCookie = reqHeaders.get('cookie');
    if (!incomingAuth) incomingAuth = reqHeaders.get('authorization');
    if (!incomingChildId) incomingChildId = reqHeaders.get('x-child-student-id');
    if (!incomingUa) incomingUa = reqHeaders.get('user-agent');
    if (!incomingForwardedFor) incomingForwardedFor = reqHeaders.get('x-forwarded-for');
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
  if (incomingUa && !outboundHeaders.has('user-agent')) {
    outboundHeaders.set('user-agent', incomingUa);
  }
  if (incomingForwardedFor && !outboundHeaders.has('x-forwarded-for')) {
    outboundHeaders.set('x-forwarded-for', incomingForwardedFor);
  }

  // Strip any client-supplied actor spoofing headers
  outboundHeaders.delete('x-user-actor');
  outboundHeaders.delete('x-user-id');

  try {
    const upstream = await fetch(targetUrl, {
      ...init,
      headers: outboundHeaders,
      cache: 'no-store',
    });

    const contentType = upstream.headers.get('content-type') || 'application/json';
    const rawBody = await upstream.text();

    const response = new NextResponse(rawBody, {
      status: upstream.status,
      headers: {
        'content-type': contentType,
        'cache-control': 'no-store',
      },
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
    return NextResponse.json(
      {
        success: false,
        code: 'BACKEND_UNAVAILABLE',
        error: 'Backend API server is unavailable. Please ensure @mafed/api is running.',
        detail: error?.message || 'Connection refused',
      },
      { status: 503 },
    );
  }
}
