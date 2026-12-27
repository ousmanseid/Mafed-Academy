import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The academic result registers for the Registrar and leadership. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/progression/registers${q ? `?${q}` : ''}`, {}, request);
}
