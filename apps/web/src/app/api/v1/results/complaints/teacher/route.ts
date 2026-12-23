import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Result complaints about the signed-in teacher's classes and courses. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/results/complaints/teacher${q ? `?${q}` : ''}`, {}, request);
}
