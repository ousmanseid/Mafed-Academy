import { proxyApiResponse } from '@/lib/server/api-proxy';

/**
 * ZERO-MOCK: the public announcement feed is proxied from the authoritative
 * NestJS API. No hard-coded announcements are served from the web tier.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.toString();
  return proxyApiResponse(`/communications/announcements/feed${query ? `?${query}` : ''}`, {}, request);
}
