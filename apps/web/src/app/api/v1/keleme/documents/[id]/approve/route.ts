import { proxyApiResponse } from '@/lib/server/api-proxy';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyApiResponse(
    `/keleme/documents/${encodeURIComponent(id)}/approve`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
