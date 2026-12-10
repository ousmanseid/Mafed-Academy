import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Registrar: apply the standard grade course catalog to an academic year (idempotent). */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/academics/curriculum/apply-catalog',
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
