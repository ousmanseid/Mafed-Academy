import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: { id: string } },
) {
  return proxyApiResponse(
    `/admissions/campaigns/${encodeURIComponent(context.params.id)}/activate`,
    { method: 'POST' },
    request,
  );
}
