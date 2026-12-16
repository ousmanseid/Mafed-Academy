import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Examinations of the signed-in student's grade and academic year. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/students/me/examinations${q ? `?${q}` : ''}`, {}, request);
}
