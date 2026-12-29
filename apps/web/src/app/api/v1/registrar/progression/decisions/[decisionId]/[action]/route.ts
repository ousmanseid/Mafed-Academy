import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

const ALLOWED_ACTIONS = new Set(['promote', 'repeat', 'stream']);

export async function POST(
  request: Request,
  { params }: { params: { decisionId: string; action: string } },
) {
  const { decisionId, action } = await Promise.resolve(params);
  if (!ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json({ message: 'Unsupported progression action.' }, { status: 404 });
  }
  return proxyApiResponse(
    `/progression/decisions/${decisionId}/${action}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
