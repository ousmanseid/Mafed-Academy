import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The signed-in user's notification preferences (the API keys them to the session user). */
export async function GET(request: Request) {
  return proxyApiResponse('/profile/notification-preferences', {}, request);
}

export async function PUT(request: Request) {
  return proxyApiResponse(
    '/profile/notification-preferences',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
