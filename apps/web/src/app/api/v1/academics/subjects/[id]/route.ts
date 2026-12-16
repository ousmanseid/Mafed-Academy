import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/academics/subjects/${encodeURIComponent(context.params.id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/academics/subjects/${encodeURIComponent(context.params.id)}`,
    { method: 'DELETE' },
    request,
  );
}
