import { proxyStreamResponse } from '@/lib/server/stream-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: { fileId: string } },
) {
  return proxyStreamResponse(`/files/${encodeURIComponent(context.params.fileId)}/view`, request);
}
