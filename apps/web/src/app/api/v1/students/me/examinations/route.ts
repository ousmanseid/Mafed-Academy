import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Examinations of the signed-in student's grade and academic year. */
export async function GET(request: Request) {
  return proxyApiResponse('/students/me/examinations', {}, request);
}
