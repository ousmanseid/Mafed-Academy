import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: { id: string } },
) {
  return proxyApiResponse(
    `/superadmin/actors/${encodeURIComponent(context.params.id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

export async function DELETE(
  request: Request,
  context: { params: { id: string } },
) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(
    `/superadmin/actors/${encodeURIComponent(context.params.id)}${q ? `?${q}` : ''}`,
    { method: 'DELETE' },
    request,
  );
}
