import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/gradehead/sections', {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/gradehead/sections/balance',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
