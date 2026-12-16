import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const search = new URL(request.url).search;
  return proxyApiResponse(`/registrar/students/${encodeURIComponent(params.id)}/courses${search}`, { method: 'GET' }, request);
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/registrar/students/${encodeURIComponent(params.id)}/courses`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
