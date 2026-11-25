import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/registrar/students/${encodeURIComponent(context.params.id)}/withdraw`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
