import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

export async function GET(request: Request, { params }: Ctx) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/messaging/conversations/${encodeURIComponent(params.id)}/messages${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request, { params }: Ctx) {
  return proxyApiResponse(`/messaging/conversations/${encodeURIComponent(params.id)}/messages`, { method: 'POST' }, request);
}
