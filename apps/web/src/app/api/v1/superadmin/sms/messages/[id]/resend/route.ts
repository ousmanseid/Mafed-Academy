import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/superadmin/sms/messages/${encodeURIComponent(context.params.id)}/resend`,
    { method: 'POST' },
    request,
  );
}
