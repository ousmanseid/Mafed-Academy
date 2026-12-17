import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Academic years and examinations of the Head of Grade's grade. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/gradehead/consolidated/examinations${q ? `?${q}` : ''}`, {}, request);
}
