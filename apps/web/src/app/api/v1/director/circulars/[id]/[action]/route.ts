import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

const ALLOWED = new Set(['publish', 'withdraw']);

export async function POST(
  request: Request,
  { params }: { params: { id: string; action: string } },
) {
  if (!ALLOWED.has(params.action)) {
    return NextResponse.json({ error: 'Unsupported circular action.' }, { status: 400 });
  }
  return proxyApiResponse(
    `/director/circulars/${params.id}/${params.action}`,
    { method: 'POST' },
    request,
  );
}
