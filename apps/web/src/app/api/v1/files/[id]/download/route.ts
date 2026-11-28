import { NextResponse } from 'next/server';
import { getBackendApiBaseUrl } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const reqUrl = new URL(request.url);
  const targetUrl = `${getBackendApiBaseUrl()}/files/${encodeURIComponent(id)}/download${reqUrl.search}`;

  const outboundHeaders = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) outboundHeaders.set('cookie', cookie);

  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: outboundHeaders,
      cache: 'no-store',
    });

    const bytes = await upstream.arrayBuffer();
    const headers = new Headers();
    headers.set('content-type', upstream.headers.get('content-type') || 'application/octet-stream');
    const disposition = upstream.headers.get('content-disposition');
    if (disposition) headers.set('content-disposition', disposition);
    headers.set('cache-control', 'no-store');

    return new NextResponse(bytes, { status: upstream.status, headers });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        code: 'BACKEND_UNAVAILABLE',
        error: 'Backend API server is unavailable. Please ensure @mafed/api is running.',
        detail: error?.message || 'Connection refused',
      },
      { status: 503 },
    );
  }
}
