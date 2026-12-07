import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/superadmin/actors${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/superadmin/actors',
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

export async function PATCH(request: Request) {
  const { searchParams } = new URL(request.url);
  const queryId = searchParams.get('id');
  const raw = await request.text();
  let targetId = queryId;
  if (!targetId) {
    try {
      targetId = JSON.parse(raw)?.id;
    } catch {}
  }
  if (!targetId) {
    return NextResponse.json(
      { success: false, message: 'Actor id is required to update an actor account.' },
      { status: 400 },
    );
  }
  return proxyApiResponse(
    `/superadmin/actors/${encodeURIComponent(targetId)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: raw,
    },
    request,
  );
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  const hard = searchParams.get('hard');
  const reason = searchParams.get('reason');
  if (!id) {
    return NextResponse.json(
      { success: false, message: 'Actor id query parameter is required.' },
      { status: 400 },
    );
  }
  const qs = new URLSearchParams();
  if (hard) qs.set('hard', hard);
  if (reason) qs.set('reason', reason);
  const qStr = qs.toString();
  return proxyApiResponse(
    `/superadmin/actors/${encodeURIComponent(id)}${qStr ? `?${qStr}` : ''}`,
    { method: 'DELETE' },
    request,
  );
}
