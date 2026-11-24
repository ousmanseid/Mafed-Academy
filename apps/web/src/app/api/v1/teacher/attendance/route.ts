import { proxyApiResponse } from '@/lib/server/api-proxy';

/**
 * Period attendance is read from and written to the centralized attendance
 * ledger through the NestJS API. No simulated roll-call data is returned.
 */
export async function GET(request: Request) {
  const search = new URL(request.url).search;
  return proxyApiResponse(`/attendance/period${search}`);
}

export async function POST(request: Request) {
  const body = await request.text();
  return proxyApiResponse('/attendance/period', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
}
