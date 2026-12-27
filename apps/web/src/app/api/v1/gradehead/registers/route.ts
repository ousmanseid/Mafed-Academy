import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The result registers of the Head of Grade's own grade. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/gradehead/registers${q ? `?${q}` : ''}`, {}, request);
}
