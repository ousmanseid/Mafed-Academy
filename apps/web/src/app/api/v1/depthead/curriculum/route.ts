/**
 * ZERO-MOCK: curriculum / syllabus data is proxied from the authoritative
 * NestJS academics service. No fixture data is served from this route.
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/academics/curriculum${q ? `?${q}` : ''}`);
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/academics/curriculum${q ? `?${q}` : ''}`, {
    method: 'POST',
    headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
    body: await request.text(),
  });
}
