import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: { id: string } },
) {
  return proxyApiResponse(
    `/superadmin/email-settings/outbox/${encodeURIComponent(context.params.id)}/retry`,
    { method: 'POST' },
    request,
  );
}
