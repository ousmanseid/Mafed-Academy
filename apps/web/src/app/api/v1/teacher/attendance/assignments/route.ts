import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Real active teaching assignments for the authenticated teacher. */
export async function GET(request: Request) {
  return proxyApiResponse('/attendance/period/assignments', {}, request);
}
