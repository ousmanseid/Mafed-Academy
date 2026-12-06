/**
 * ZERO-MOCK: expulsion / disciplinary cases are proxied from the authoritative
 * NestJS governance service. No fixture data is served from this route.
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/governance/disciplinary-cases${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(
    `/governance/disciplinary-cases${q ? `?${q}` : ''}`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
