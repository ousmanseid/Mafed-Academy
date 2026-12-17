import { proxyApiResponse } from '@/lib/server/api-proxy';

export async function POST(request: Request) {
  const body = await request.text();
  return proxyApiResponse(
    '/keleme/documents/upload-pdf',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    },
    request,
  );
}
