import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/director/curriculum', {}, request);
}

export async function PUT(request: Request) {
  return proxyApiResponse(
    '/director/curriculum/policies',
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
