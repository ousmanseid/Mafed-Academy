import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing file in upload payload.' }, { status: 400 });
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    return proxyApiResponse(
      '/hr/documents/upload',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          originalFilename: file.name,
          mimeType: file.type || 'application/pdf',
          contentBase64: bytes.toString('base64'),
        }),
      },
      request,
    );
  }

  return proxyApiResponse(
    '/hr/documents/upload',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
