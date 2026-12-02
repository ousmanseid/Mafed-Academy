import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { serial: string } },
) {
  return proxyApiResponse(
    `/student-services/id-cards/${encodeURIComponent(params.serial)}/revoke`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
