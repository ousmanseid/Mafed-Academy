import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Opens an institutional request (ticket number and SLA are assigned by the API). */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/communications/requests',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
