import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  return proxyApiResponse(`/hr/employees/${params.id}`, {}, request);
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } },
) {
  return proxyApiResponse(
    `/hr/employees/${params.id}`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
