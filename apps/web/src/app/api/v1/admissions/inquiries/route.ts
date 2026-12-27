/**
 * Website contact-form inquiries for the admissions desk. Read-only proxy; the API enforces roles
 * (Admissions / Registrar / Director / Admin) and paginates (q, reply, delivery, take, skip).
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const q = new URLSearchParams();
  for (const key of ['q', 'take', 'skip', 'reply', 'delivery']) {
    const v = incoming.get(key);
    if (v) q.set(key, v);
  }
  const qs = q.toString();
  return proxyApiResponse(`/admissions/inquiries${qs ? `?${qs}` : ''}`, { cache: 'no-store' }, request);
}
