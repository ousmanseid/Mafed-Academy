import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/gradehead/houses', {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/gradehead/houses',
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
