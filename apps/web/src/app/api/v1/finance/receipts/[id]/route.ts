import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Receipt detail; the API enforces that students and guardians only see their own receipts.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  if (!UUID_RE.test(params.id)) {
    return NextResponse.json({ error: { message: 'Invalid receipt id.' } }, { status: 400 });
  }
  return proxyApiResponse(`/finance/receipts/${params.id}`, {}, request);
}
