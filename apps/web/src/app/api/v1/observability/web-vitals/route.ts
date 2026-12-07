import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

// Real-user page metrics (no user data) for the API's web-vitals histogram. Without this route the
// browser reporter's POSTs ended in a 404 and production never received any samples.
export async function POST(request: Request) {
  return proxyApiResponse('/observability/web-vitals', { method: 'POST' }, request);
}
