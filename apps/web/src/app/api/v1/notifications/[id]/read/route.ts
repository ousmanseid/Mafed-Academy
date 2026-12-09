import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Marks one of the signed-in user's notifications as read (the API checks the recipient). */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/communications/notifications/${encodeURIComponent(params.id)}/read`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    },
    request,
  );
}
