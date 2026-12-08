import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(`/examinations/results/packages/${encodeURIComponent(params.id)}/lines`, {}, request);
}
