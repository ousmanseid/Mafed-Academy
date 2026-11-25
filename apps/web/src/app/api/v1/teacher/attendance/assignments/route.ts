import { proxyApiResponse } from '@/lib/server/api-proxy';

/** Real active teaching assignments for the authenticated teacher. */
export async function GET() {
  return proxyApiResponse('/attendance/period/assignments');
}
