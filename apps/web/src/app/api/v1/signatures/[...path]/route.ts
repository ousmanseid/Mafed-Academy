import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Signatures on printed documents. The API decides who may read or sign each. */
const ID = '[0-9a-fA-F-]{36}';
const PATHS = {
  GET: new RegExp(`^(mine|waiting|results|register|timetable|finance-report|receipt/${ID}|id-card/${ID})$`),
  POST: /^(mine|sign|auto|finance-report)$/,
  DELETE: /^mine$/,
};
type Context = { params: { path: string[] } };

async function forward(method: keyof typeof PATHS, request: Request, { params }: Context) {
  const path = params.path.join('/');
  if (!PATHS[method].test(path)) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  const q = method === 'GET' ? new URL(request.url).searchParams.toString() : '';
  return proxyApiResponse(`/signatures/${path}${q ? `?${q}` : ''}`, method === 'GET' ? {} : { method }, request);
}
export const GET = (request: Request, context: Context) => forward('GET', request, context);
export const POST = (request: Request, context: Context) => forward('POST', request, context);
export const DELETE = (request: Request, context: Context) => forward('DELETE', request, context);
