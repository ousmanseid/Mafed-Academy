import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const bytes = Buffer.from(await request.arrayBuffer());
  return proxyApiResponse(
    '/files/upload',
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: bytes,
    },
    request,
  );
}
