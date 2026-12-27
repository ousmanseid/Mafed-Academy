import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The result register of the sections and subjects the signed-in teacher teaches. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/teacher/registers${q ? `?${q}` : ''}`, {}, request);
}
