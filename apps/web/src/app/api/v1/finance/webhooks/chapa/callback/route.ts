/** Chapa callback_url relay: the API ignores any status in the query and verifies with Chapa. */
import { NextResponse } from 'next/server';
import { getBackendApiBaseUrl } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  const res = await fetch(`${getBackendApiBaseUrl()}/finance/webhooks/chapa/callback${q ? `?${q}` : ''}`, { cache: 'no-store' });
  return NextResponse.json({ received: res.ok }, { status: res.ok ? 200 : 502 });
}
