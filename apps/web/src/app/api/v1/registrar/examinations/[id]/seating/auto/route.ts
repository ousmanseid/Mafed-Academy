import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Seats every candidate in the chosen classrooms. */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/examinations/setup/${encodeURIComponent(params.id)}/seating/auto`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
