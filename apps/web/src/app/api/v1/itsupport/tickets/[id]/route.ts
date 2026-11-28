import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
) {
  return proxyApiResponse(
    `/itsupport/tickets/${params.id}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
