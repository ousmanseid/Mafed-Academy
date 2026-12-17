import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Requests submitted by the signed-in user, with their non-internal comment thread. */
export async function GET(request: Request) {
  return proxyApiResponse('/communications/requests/my-requests', {}, request);
}
