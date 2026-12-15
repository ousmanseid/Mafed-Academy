import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Provisional semester ranking of the Head of Grade's grade for one examination. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/gradehead/rank-preview${q ? `?${q}` : ''}`, {}, request);
}
