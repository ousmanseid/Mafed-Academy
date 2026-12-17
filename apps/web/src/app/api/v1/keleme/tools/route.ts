import { proxyApiResponse } from '@/lib/server/api-proxy';

export async function GET(request: Request) {
  return proxyApiResponse('/keleme/tools', { method: 'GET' }, request);
}
