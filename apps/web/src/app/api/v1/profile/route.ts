import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Unified profile (every actor): the signed-in user's own person / staff record. */
export async function GET(request: Request) {
  return proxyApiResponse('/staff/me', {}, request);
}

/** Updates the signed-in user's own contact details (phone, office location). */
export async function PUT(request: Request) {
  return proxyApiResponse(
    '/staff/me/contact',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
