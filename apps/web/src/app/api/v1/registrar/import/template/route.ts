import { proxyStreamResponse } from '@/lib/server/stream-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyStreamResponse('/registrar/import/template', request);
}
