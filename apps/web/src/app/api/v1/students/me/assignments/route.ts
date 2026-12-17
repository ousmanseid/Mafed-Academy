import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Coursework of the signed-in student's class with their own latest submission. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/students/me/assignments${q ? `?${q}` : ''}`, {}, request);
}
