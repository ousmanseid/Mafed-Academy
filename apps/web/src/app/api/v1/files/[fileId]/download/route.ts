import { proxyStreamResponse } from '@/lib/server/stream-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: { fileId: string } },
) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyStreamResponse(
    `/files/${encodeURIComponent(context.params.fileId)}/download${q ? `?${q}` : ''}`,
    request,
  );
}
