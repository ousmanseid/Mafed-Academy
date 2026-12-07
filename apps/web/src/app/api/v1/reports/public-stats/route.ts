import { proxyApiResponse } from '@/lib/server/api-proxy';

/**
 * ZERO-MOCK: public statistics are proxied from the authoritative NestJS API.
 * No fabricated totals are served from the web tier.
 */
export async function GET(request: Request) {
  return proxyApiResponse('/reports/public-stats', {}, request);
}
