import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get('token') || '';
  return proxyApiResponse(
    `/public/vacancies/track?token=${encodeURIComponent(token)}`,
    {},
    request,
  );
}
