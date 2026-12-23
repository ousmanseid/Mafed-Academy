import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ referenceId: string; replyId: string }> },
) {
  const { referenceId, replyId } = await context.params;
  return proxyApiResponse(
    `/admissions/inquiries/${encodeURIComponent(referenceId)}/replies/${encodeURIComponent(replyId)}/retry`,
    { method: 'POST', body: '{}' },
    request,
  );
}
