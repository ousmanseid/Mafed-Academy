import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Saves every cell of the teacher's gradebook in one request (blank cells are "not entered"). */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/teacher/gradebook/draft-all',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
