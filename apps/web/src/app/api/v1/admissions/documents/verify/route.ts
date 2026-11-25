import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const raw = await request.text();
  let parsed: any = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const documentId = parsed?.documentId || parsed?.id;
  if (!documentId) {
    return NextResponse.json({ success: false, error: 'documentId is required.' }, { status: 400 });
  }

  const action = parsed?.decision === 'Rejected' ? 'reject' : 'verify';
  return proxyApiResponse(
    `/admissions/documents/${encodeURIComponent(String(documentId))}/${action}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(parsed),
    },
    request,
  );
}
