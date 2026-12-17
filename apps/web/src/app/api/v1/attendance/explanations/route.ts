import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Student / parent absence explanation for one attendance record (the API checks ownership). */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/attendance/explanations',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
