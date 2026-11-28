import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Real active section roster, scoped to the teacher's assignment (BR-017). */
export async function GET(request: Request) {
  const search = new URL(request.url).search;
  return proxyApiResponse(`/attendance/period/roster${search}`, {}, request);
}
