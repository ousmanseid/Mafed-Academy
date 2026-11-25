/**
 * ZERO-MOCK: the registrar student roster and enrollment state transitions are
 * proxied from the authoritative NestJS student lifecycle service. No fixture
 * data is served from this route.
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/students${q ? `?${q}` : ''}`);
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/students${q ? `?${q}` : ''}`, {
    method: 'POST',
    headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
    body: await request.text(),
  });
}

export async function PATCH(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/students${q ? `?${q}` : ''}`, {
    method: 'PATCH',
    headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
    body: await request.text(),
  });
}
