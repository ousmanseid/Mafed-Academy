import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(`/gradehead/timetables/${encodeURIComponent(params.id)}`, {}, request);
}

/** Discards an unpublished draft. */
export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(`/gradehead/timetables/${encodeURIComponent(params.id)}`, { method: 'DELETE' }, request);
}
