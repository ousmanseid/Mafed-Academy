/**
 * ZERO-MOCK: applicant dossiers are proxied from the authoritative NestJS
 * admissions service. No fixture data is served from this route.
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/admissions/applications${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(
    `/admissions/applications${q ? `?${q}` : ''}`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
