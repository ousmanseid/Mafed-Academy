import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.json();
  return proxyApiResponse(
    '/public/vacancies/track/lookup',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    request,
  );
}
