import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { linkId: string } },
) {
  return proxyApiResponse(
    `/registrar/guardians/links/${encodeURIComponent(params.linkId)}/deactivate`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text().catch(() => '{}'),
    },
    request,
  );
}
