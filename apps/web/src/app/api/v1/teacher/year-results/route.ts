import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Academic-year results of the sections and subjects the teacher teaches. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/teacher/year-results${q ? `?${q}` : ''}`, {}, request);
}
