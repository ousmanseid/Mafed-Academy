import { proxyStreamResponse } from '@/lib/server/stream-proxy';

export const dynamic = 'force-dynamic';

/** A message attachment; the API serves it only to members of its conversation. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  return proxyStreamResponse(`/messaging/attachments/${encodeURIComponent(params.id)}`, request);
}
