import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/academics/curriculum/${encodeURIComponent(context.params.id)}`,
    { method: 'DELETE' },
    request,
  );
}
