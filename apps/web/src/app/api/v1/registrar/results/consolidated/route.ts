import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Consolidated class results for the Registrar's final review. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/examinations/results/consolidated${q ? `?${q}` : ''}`, {}, request);
}
