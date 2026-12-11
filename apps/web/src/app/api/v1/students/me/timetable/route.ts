import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The signed-in student's published class timetable. */
export async function GET(request: Request) {
  return proxyApiResponse('/students/me/timetable', {}, request);
}
