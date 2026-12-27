import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(`/students/${encodeURIComponent(context.params.id)}/transcript`, {}, request);
}
