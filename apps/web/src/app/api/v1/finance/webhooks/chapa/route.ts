/**
 * Chapa webhook relay for deployments where only the web app is public. The raw body and the
 * signature headers are forwarded byte-for-byte; the API verifies the HMAC and re-checks every
 * outcome with Chapa's verify endpoint, so nothing here is trusted.
 */
import { NextResponse } from 'next/server';
import { getBackendApiBaseUrl } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const raw = await request.text();
  const headers: Record<string, string> = { 'content-type': request.headers.get('content-type') || 'application/json' };
  for (const h of ['x-chapa-signature', 'chapa-signature']) {
    const v = request.headers.get(h);
    if (v) headers[h] = v;
  }
  const res = await fetch(`${getBackendApiBaseUrl()}/finance/webhooks/chapa`, { method: 'POST', headers, body: raw, cache: 'no-store' });
  const text = await res.text();
  return new NextResponse(text, { status: res.status, headers: { 'content-type': 'application/json' } });
}
