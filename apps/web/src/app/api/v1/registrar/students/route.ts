/**
 * ZERO-MOCK: the registrar student roster and enrollment state transitions are
 * proxied from the authoritative NestJS registrar service. No fixture data is served.
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/registrar/students${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/registrar/direct-registration',
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

export async function PATCH(request: Request) {
  const raw = await request.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const target = parsed?.studentId || parsed?.id || parsed?.studentCode;
  const backendPath = target ? `/registrar/students/${encodeURIComponent(String(target))}` : '/registrar/students';
  return proxyApiResponse(
    backendPath,
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: raw,
    },
    request,
  );
}
