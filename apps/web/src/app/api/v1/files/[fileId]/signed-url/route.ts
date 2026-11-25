import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: { fileId: string } },
) {
  return proxyApiResponse(`/files/${encodeURIComponent(context.params.fileId)}/signed-url`, {}, request);
}
