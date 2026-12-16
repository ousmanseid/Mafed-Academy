import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Owner of an expired activation link asks for a new one (sent to the address on the account). */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/accounts/activate/request-new',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
