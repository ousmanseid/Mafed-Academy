import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, { params }: { params: { id: string; registrationId: string } }) {
  return proxyApiResponse(
    `/registrar/students/${encodeURIComponent(params.id)}/courses/${encodeURIComponent(params.registrationId)}`,
    { method: 'DELETE' },
    request,
  );
}
