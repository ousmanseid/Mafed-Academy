import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/keleme/conversations', {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/keleme/conversations',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

/** Clear history: deletes all of the caller's own conversations. */
export async function DELETE(request: Request) {
  return proxyApiResponse('/keleme/conversations', { method: 'DELETE' }, request);
}
