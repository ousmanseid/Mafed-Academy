import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Which assessments (Test, Assignment, Final Examination) the examination uses. */
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/examinations/setup/${encodeURIComponent(params.id)}/assessments`,
    { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
