import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Candidate's own contract, resolved only from the secret link token. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get('token') || '';
  return proxyApiResponse(
    `/public/vacancies/contract?token=${encodeURIComponent(token)}`,
    {},
    request,
  );
}
