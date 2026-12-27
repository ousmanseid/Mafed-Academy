import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Promotion or repeating for the selected students in one request. */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/progression/bulk',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
