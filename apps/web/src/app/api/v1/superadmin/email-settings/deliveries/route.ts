import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const q = new URLSearchParams();
  for (const key of ['status', 'templateType', 'failureKind', 'retryingOnly', 'search', 'dateFrom', 'dateTo', 'page', 'pageSize']) {
    const v = incoming.get(key);
    if (v) q.set(key, v);
  }
  const qs = q.toString();
  return proxyApiResponse(`/superadmin/email-settings/deliveries${qs ? `?${qs}` : ''}`, { cache: 'no-store' }, request);
}
