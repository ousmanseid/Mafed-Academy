import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyApiResponse(
    `/teacher/assignments/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
