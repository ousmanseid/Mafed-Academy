import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  return proxyApiResponse(
    `/hr/employees/${params.id}/resend-activation`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
