import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** A student questions a preliminary mark. */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/results/complaints',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
