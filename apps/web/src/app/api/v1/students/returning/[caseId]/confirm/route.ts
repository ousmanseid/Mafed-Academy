import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: { caseId: string } },
) {
  return proxyApiResponse(
    `/students/returning/${encodeURIComponent(context.params.caseId)}/confirm`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
