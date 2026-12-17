import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Head of Grade: grades, years, semesters and timetable versions of a grade. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/gradehead/timetables${q ? `?${q}` : ''}`, {}, request);
}

/** Opens (or creates) the grade's draft timetable for a semester. */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/gradehead/timetables',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
