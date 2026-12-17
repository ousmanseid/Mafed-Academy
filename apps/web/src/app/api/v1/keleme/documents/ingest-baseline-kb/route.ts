import { proxyApiResponse } from '@/lib/server/api-proxy';

export async function POST(request: Request) {
  return proxyApiResponse(
    '/keleme/documents/ingest-baseline-kb',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    },
    request,
  );
}
