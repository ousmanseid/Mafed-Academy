import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { guardianId: string } },
) {
  return proxyApiResponse(
    `/registrar/guardians/${encodeURIComponent(params.guardianId)}/resend-activation`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text().catch(() => '{}'),
    },
    request,
  );
}
