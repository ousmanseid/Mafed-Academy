import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { decisionId: string } },
) {
  const { decisionId } = await Promise.resolve(params);
  return proxyApiResponse(`/progression/decisions/${decisionId}`, {}, request);
}
