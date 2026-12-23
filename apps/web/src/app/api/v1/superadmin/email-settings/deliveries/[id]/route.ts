import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyApiResponse(
    `/superadmin/email-settings/deliveries/${encodeURIComponent(id)}`,
    { cache: 'no-store' },
    request,
  );
}
