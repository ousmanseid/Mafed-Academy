import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: { userId: string } },
) {
  return proxyApiResponse(
    `/superadmin/lockouts/${encodeURIComponent(context.params.userId)}/unlock`,
    { method: 'POST' },
    request,
  );
}
