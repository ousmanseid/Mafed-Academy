import { headers } from 'next/headers';
import { NextResponse } from 'next/server';

export const API_BASE_URL =
  process.env.API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api/v1';

/**
 * Server-side proxy to the authoritative NestJS API.
 * The signed HttpOnly session cookie is forwarded unchanged so RBAC guards can
 * authorize the request. No response data is synthesized or cached here.
 */
export async function callApi(apiPath: string, init: RequestInit = {}): Promise<Response> {
  const requestHeaders = new Headers(init.headers);
  const incomingCookie = headers().get('cookie');
  if (incomingCookie) requestHeaders.set('cookie', incomingCookie);

  return fetch(`${API_BASE_URL}${apiPath}`, {
    ...init,
    headers: requestHeaders,
    cache: 'no-store',
  });
}

export async function proxyApiResponse(
  apiPath: string,
  init: RequestInit = {}
): Promise<NextResponse> {
  try {
    const upstream = await callApi(apiPath, init);
    const text = await upstream.text();
    const data = text ? JSON.parse(text) : null;
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    return NextResponse.json(
      {
        message:
          'The institutional service is temporarily unavailable. No offline or simulated data is used.',
      },
      { status: 503 }
    );
  }
}
