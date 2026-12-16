import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/depthead/curriculum${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/depthead/curriculum',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
