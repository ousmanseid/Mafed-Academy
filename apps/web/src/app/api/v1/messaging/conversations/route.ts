import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** The signed-in user's conversations (search with ?q=). */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/messaging/conversations${q ? `?${q}` : ''}`, {}, request);
}

/** Starts (or reopens) a direct conversation with its first message. */
export async function POST(request: Request) {
  return proxyApiResponse('/messaging/conversations', { method: 'POST' }, request);
}
