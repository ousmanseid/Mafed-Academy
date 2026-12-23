import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return proxyApiResponse('/superadmin/email-settings/sync-inbox', { method: 'POST', body: '{}' }, request);
}
