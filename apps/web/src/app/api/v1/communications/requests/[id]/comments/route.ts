import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Adds a comment to a request the signed-in user may see (the API checks visibility). */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/communications/requests/${encodeURIComponent(params.id)}/comments`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
