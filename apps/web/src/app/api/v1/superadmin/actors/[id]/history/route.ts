import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: { id: string } },
) {
  return proxyApiResponse(
    `/superadmin/actors/${encodeURIComponent(context.params.id)}/history`,
    {},
    request,
  );
}
