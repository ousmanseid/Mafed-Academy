import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PUT(request: Request) {
  return proxyApiResponse(
    '/superadmin/sms/switch',
    { method: 'PUT', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
