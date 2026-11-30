import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { search } = new URL(request.url);
  return proxyApiResponse(`/keleme/monitoring${search || ''}`, {}, request);
}
