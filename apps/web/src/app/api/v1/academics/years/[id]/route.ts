import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/academics/years/${encodeURIComponent(context.params.id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

export async function POST(request: Request, context: { params: { id: string } }) {
  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action') || 'set-current';
  return proxyApiResponse(
    `/academics/years/${encodeURIComponent(context.params.id)}/${encodeURIComponent(action)}`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
