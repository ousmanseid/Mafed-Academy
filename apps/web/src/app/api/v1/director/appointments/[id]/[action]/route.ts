import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

const ALLOWED = new Set(['activate', 'end']);

export async function POST(
  request: Request,
  { params }: { params: { id: string; action: string } },
) {
  if (!ALLOWED.has(params.action)) {
    return NextResponse.json({ error: 'Unsupported appointment action.' }, { status: 400 });
  }
  return proxyApiResponse(
    `/director/appointments/${params.id}/${params.action}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
