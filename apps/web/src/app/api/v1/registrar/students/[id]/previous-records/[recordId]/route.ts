import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, { params }: { params: { id: string; recordId: string } }) {
  return proxyApiResponse(
    `/registrar/students/${encodeURIComponent(params.id)}/previous-records/${encodeURIComponent(params.recordId)}`,
    { method: 'DELETE' },
    request,
  );
}
