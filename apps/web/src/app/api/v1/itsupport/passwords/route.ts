/**
 * ZERO-MOCK: supervised credential resets are proxied from the authoritative
 * NestJS accounts service. No fixture data is served from this route.
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/accounts${q ? `?${q}` : ''}`);
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/accounts/reset-password${q ? `?${q}` : ''}`, {
    method: 'POST',
    headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
    body: await request.text(),
  });
}
