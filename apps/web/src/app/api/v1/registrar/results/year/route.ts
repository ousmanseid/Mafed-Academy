import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Academic-year results table (S1, S2, Average, totals, ranks) of a grade for the Registrar. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/examinations/results/year${q ? `?${q}` : ''}`, {}, request);
}
