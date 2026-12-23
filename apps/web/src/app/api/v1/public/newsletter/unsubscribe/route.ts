import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return proxyApiResponse(
    '/public/newsletter/unsubscribe',
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

/** Links in earlier emails point here: open the page with the button instead. */
export function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') || '';
  return new Response(null, {
    status: 307,
    headers: { location: `/newsletter/unsubscribe?token=${encodeURIComponent(token)}`, 'referrer-policy': 'no-referrer' },
  });
}
