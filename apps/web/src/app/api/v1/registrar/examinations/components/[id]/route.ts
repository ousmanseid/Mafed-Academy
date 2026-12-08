import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(`/examinations/components/${encodeURIComponent(params.id)}`, { method: 'DELETE' }, request);
}
