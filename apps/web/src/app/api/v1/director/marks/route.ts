import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/director/marks', {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/director/marks',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
