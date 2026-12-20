import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const q = new URLSearchParams();
  for (const key of ['limit', 'ref']) {
    const v = incoming.get(key);
    if (v) q.set(key, v);
  }
  const qs = q.toString();
  return proxyApiResponse(`/superadmin/email-settings/inbox${qs ? `?${qs}` : ''}`, { cache: 'no-store' }, request);
}
