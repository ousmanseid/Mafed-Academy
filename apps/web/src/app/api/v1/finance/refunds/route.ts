/**
 * ZERO-MOCK: refund / adjustment requests are proxied from the authoritative
 * NestJS finance service. No fixture data is served from this route.
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/finance/refunds${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  const raw = await request.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  if (parsed?.adjustmentType && parsed.adjustmentType !== 'Refund') {
    return proxyApiResponse(
      '/finance/adjustments',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: raw,
      },
      request,
    );
  }
  return proxyApiResponse(
    `/finance/refunds/request${q ? `?${q}` : ''}`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: raw,
    },
    request,
  );
}
