import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

const ALLOWED_ACTIONS = new Set(['authorize', 'evaluate']);

export async function POST(
  request: Request,
  { params }: { params: { decisionId: string; action: string } },
) {
  const { decisionId, action } = await Promise.resolve(params);
  if (!ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json({ message: 'Unsupported supplementary action.' }, { status: 404 });
  }
  return proxyApiResponse(
    `/progression/decisions/${decisionId}/supplementary/${action}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
