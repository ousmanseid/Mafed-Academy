import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  return proxyApiResponse(
    `/gradehead/cases/${params.id}/transition`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
