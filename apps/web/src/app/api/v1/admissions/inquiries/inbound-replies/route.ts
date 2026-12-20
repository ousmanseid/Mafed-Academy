import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const limit = new URL(request.url).searchParams.get('limit');
  const qs = limit ? `?limit=${encodeURIComponent(limit)}` : '';
  return proxyApiResponse(`/admissions/inquiries/inbound-replies${qs}`, { cache: 'no-store' }, request);
}
