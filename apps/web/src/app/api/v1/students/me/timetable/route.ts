import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The signed-in student's published class timetable. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/students/me/timetable${q ? `?${q}` : ''}`, {}, request);
}
