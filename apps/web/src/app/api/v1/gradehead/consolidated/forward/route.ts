import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Head of Grade approves a complete section's results and forwards them to the Registrar. */
export async function POST(request: Request) {
  return proxyApiResponse(
    '/gradehead/consolidated/forward',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}
