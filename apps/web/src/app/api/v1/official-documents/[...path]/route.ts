import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';
import { renderOfficialDocument, type IssuedDocument } from '@/lib/server/official-document-pdf';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ID = '[0-9a-fA-F-]{36}';
const GET_PATHS = new RegExp(`^(verify/[0-9A-Za-z-]{23}|requests/${ID}/review)$`);
const PDF_PATH = new RegExp(`^(${ID})/pdf$`);
const POST_PATHS = new RegExp(`^(requests|requests/${ID}/(verify|return|approve)|${ID}/(revoke|reissue))$`);

/** Transcripts and graduation certificates. `<id>/pdf` prints the issued copy; the API decides who may read it. */
export async function GET(request: Request, { params }: { params: { path: string[] } }) {
  const path = params.path.join('/');
  const pdf = path.match(PDF_PATH);
  if (pdf) {
    const res = await proxyApiResponse(`/official-documents/${pdf[1]}`, {}, new Request(request.url, { headers: withoutCompression(request) }));
    if (!res.ok) return res;
    const doc = (await res.json()).data as IssuedDocument;
    const bytes = await renderOfficialDocument(doc);
    const download = new URL(request.url).searchParams.get('download') === '1';
    return new NextResponse(bytes as unknown as BodyInit, {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${doc.documentNumber}.pdf"`,
        'cache-control': 'private, no-store',
      },
    });
  }
  if (!GET_PATHS.test(path)) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  return proxyApiResponse(`/official-documents/${path}`, {}, request);
}

export async function POST(request: Request, { params }: { params: { path: string[] } }) {
  const path = params.path.join('/');
  if (!POST_PATHS.test(path)) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  return proxyApiResponse(`/official-documents/${path}`, { method: 'POST' }, request);
}

/** The proxy compresses for the browser; here the answer is read on the server. */
function withoutCompression(request: Request): Headers {
  const headers = new Headers(request.headers);
  headers.set('accept-encoding', 'identity');
  return headers;
}
