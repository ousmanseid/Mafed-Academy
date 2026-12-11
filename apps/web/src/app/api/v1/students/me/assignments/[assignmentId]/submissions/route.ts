import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Submits a new version of the signed-in student's work for one assignment of their class. */
export async function POST(request: Request, { params }: { params: { assignmentId: string } }) {
  return proxyApiResponse(
    `/students/me/assignments/${encodeURIComponent(params.assignmentId)}/submissions`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
