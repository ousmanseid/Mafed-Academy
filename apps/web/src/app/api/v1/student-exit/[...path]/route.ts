import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** Graduation, transfer requests, former students and document fees. The API decides who may read or do each. */
const ID = '[0-9a-fA-F-]{36}';
const GET_PATHS = new RegExp(`^(summary|graduation|graduation/${ID}/check|former|documents|fees|record|settings|clearance|returns/check|transfers|transfers/mine)$`);
const POST_PATHS = new RegExp(`^(settings|clearance/exception|returns|transfers|transfers/${ID}/(transcript|cancel|review|approve|reject|complete))$`);
type Context = { params: { path: string[] } };

export async function GET(request: Request, { params }: Context) {
  const path = params.path.join('/');
  if (!GET_PATHS.test(path)) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/student-exit/${path}${q ? `?${q}` : ''}`, {}, request);
}

export async function POST(request: Request, { params }: Context) {
  const path = params.path.join('/');
  if (!POST_PATHS.test(path)) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  return proxyApiResponse(`/student-exit/${path}`, { method: 'POST' }, request);
}
