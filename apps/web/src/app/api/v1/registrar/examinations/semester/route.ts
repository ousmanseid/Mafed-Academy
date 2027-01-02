import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Mark entry of one semester for some or all grades. */
export async function POST(request: Request) {
  return proxyApiResponse('/examinations/setup/semester', { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() }, request);
}
