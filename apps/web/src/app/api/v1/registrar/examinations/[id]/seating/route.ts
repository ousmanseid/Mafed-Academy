import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Final-examination halls and seats of one examination. */
export async function GET(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(`/examinations/setup/${encodeURIComponent(params.id)}/seating`, {}, request);
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(`/examinations/setup/${encodeURIComponent(params.id)}/seating`, { method: 'DELETE' }, request);
}
