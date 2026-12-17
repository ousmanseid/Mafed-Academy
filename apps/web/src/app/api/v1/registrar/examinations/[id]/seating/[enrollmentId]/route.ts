import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Sets one candidate's hall and seat. */
export async function PUT(request: Request, { params }: { params: { id: string; enrollmentId: string } }) {
  return proxyApiResponse(
    `/examinations/setup/${encodeURIComponent(params.id)}/seating/${encodeURIComponent(params.enrollmentId)}`,
    { method: 'PUT', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
