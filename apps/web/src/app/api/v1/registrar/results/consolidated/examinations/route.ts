import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Examinations of a grade with their semester, for the Registrar. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/examinations/results/consolidated/examinations${q ? `?${q}` : ''}`, {}, request);
}
