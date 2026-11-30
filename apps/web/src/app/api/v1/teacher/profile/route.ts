import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/teacher/profile/details', {}, request);
}

export async function PUT(request: Request) {
  return proxyApiResponse(
    '/teacher/profile',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
