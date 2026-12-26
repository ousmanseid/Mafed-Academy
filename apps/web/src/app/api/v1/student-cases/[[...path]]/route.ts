import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Transfers, withdrawals and graduations. The API enforces who may verify (Registrar) and decide (Director). */
const POST_PATHS = /^(leaving|graduation|[0-9a-f-]{36}\/(decision|cancel))$/i;

export async function GET(request: Request, { params }: { params: { path?: string[] } }) {
  if (params.path?.length) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/student-cases${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request, { params }: { params: { path?: string[] } }) {
  const path = (params.path ?? []).join('/');
  if (!POST_PATHS.test(path)) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  return proxyApiResponse(`/student-cases/${path}`, { method: 'POST' }, request);
}
