import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The signed-in student's (or guardian's child's) preliminary marks and result complaints. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/results/preliminary/me${q ? `?${q}` : ''}`, {}, request);
}
