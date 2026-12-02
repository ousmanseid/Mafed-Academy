import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/itsupport/profile', {}, request);
}

export async function PUT(request: Request) {
  return proxyApiResponse(
    '/itsupport/profile',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
