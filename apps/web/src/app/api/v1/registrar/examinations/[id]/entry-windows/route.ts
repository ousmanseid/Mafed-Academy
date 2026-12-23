import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Mark Submission: mark-entry periods (start/end time, on/off) per assessment type of an examination. */
export async function PUT(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/examinations/setup/${encodeURIComponent(params.id)}/entry-windows`,
    { method: 'PUT', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
