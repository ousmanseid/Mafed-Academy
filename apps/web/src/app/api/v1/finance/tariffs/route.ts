import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/finance/fee-versions', {}, request);
}

export async function POST(request: Request) {
  const body = await request.text();
  let endpoint = '/finance/fee-versions/propose';
  try {
    const parsed = JSON.parse(body);
    if (parsed?.feeVersionId && parsed?.category) endpoint = '/finance/fee-items';
    else if (parsed?.action === 'freeze' && parsed?.feeVersionId) endpoint = '/finance/fee-items/schedule/freeze';
  } catch {
    // default propose
  }
  return proxyApiResponse(
    endpoint,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body,
    },
    request,
  );
}
