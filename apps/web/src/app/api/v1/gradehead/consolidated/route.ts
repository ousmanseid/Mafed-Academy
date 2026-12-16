import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Consolidated class results (students × courses, totals, semester rank) for the Head of Grade. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/gradehead/consolidated${q ? `?${q}` : ''}`, {}, request);
}
