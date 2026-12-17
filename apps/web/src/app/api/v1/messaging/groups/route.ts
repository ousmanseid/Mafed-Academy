import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Opens a department, grade staff, class or staff group conversation. */
export async function POST(request: Request) {
  return proxyApiResponse('/messaging/groups', { method: 'POST' }, request);
}
