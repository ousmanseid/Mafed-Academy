import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ referenceId: string }> },
) {
  const { referenceId } = await context.params;
  const body = await request.text();
  return proxyApiResponse(
    `/admissions/inquiries/${encodeURIComponent(referenceId)}/reply`,
    { method: 'POST', body: body || '{}' },
    request,
  );
}
