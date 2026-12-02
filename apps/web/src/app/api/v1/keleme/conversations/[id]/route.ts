import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await Promise.resolve(context.params);
  return proxyApiResponse(`/keleme/conversations/${encodeURIComponent(id)}`, {}, request);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await Promise.resolve(context.params);
  return proxyApiResponse(
    `/keleme/conversations/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    request,
  );
}
