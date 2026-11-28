import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const search = new URL(request.url).search;
  return proxyApiResponse(`/attendance/period${search}`, {}, request);
}

export async function POST(request: Request) {
  const body = await request.text();
  return proxyApiResponse(
    '/attendance/period',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    },
    request,
  );
}
