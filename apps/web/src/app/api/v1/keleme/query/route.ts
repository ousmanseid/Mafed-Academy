import { proxyApiResponse } from '@/lib/server/api-proxy';

/**
 * ZERO-MOCK: Keleme answers are proxied from the authoritative grounded-RAG
 * service. No simulated responses or fabricated citations are generated here.
 */
export async function POST(request: Request) {
  const body = await request.text();
  return proxyApiResponse(
    '/keleme/query',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    },
    request,
  );
}
