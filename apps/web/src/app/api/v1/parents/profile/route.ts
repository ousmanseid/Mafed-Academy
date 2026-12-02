import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/parents/profile', {}, request);
}

export async function PUT(request: Request) {
  return proxyApiResponse(
    '/parents/profile',
    {
      method: 'PUT',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
