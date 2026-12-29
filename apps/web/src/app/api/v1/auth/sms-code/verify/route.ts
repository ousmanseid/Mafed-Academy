import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return proxyApiResponse(
    '/accounts/sms-code/verify',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
