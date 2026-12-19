import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Academic-year results table of a section for the Head of Grade. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/gradehead/year-results${q ? `?${q}` : ''}`, {}, request);
}
