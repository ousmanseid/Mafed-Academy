import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Messaging: proxied to the API, which checks who may contact whom. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/messaging/group-options${q ? `?${q}` : ''}`, {}, request);
}
