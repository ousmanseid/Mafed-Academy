/**
 * Chapa payments BFF. Only the listed API paths are proxied; all Chapa credentials stay on the
 * API server and never reach this app or the browser.
 */
import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';
import { applicantEmailHeader } from '@/lib/server/applicant-email-header';

export const dynamic = 'force-dynamic';

const APP_NO = '[A-Za-z0-9-]{4,40}';
const GET_PATHS = [
  /^status$/,
  /^methods$/,
  /^invoices$/,
  /^transactions\/[A-Za-z0-9._-]{6,100}$/,
  // Applicants: admission fee (proof of ownership travels in the x-applicant-email header).
  new RegExp(`^applications/${APP_NO}$`),
  new RegExp(`^applications/${APP_NO}/transactions/[A-Za-z0-9._-]{6,100}$`),
];
const POST_PATHS = [/^checkout$/, /^auth-check$/, /^reconcile$/, new RegExp(`^applications/${APP_NO}/checkout$`)];

function target(params: { path: string[] }, allowed: RegExp[]): string | null {
  const p = (params.path || []).map((s) => encodeURIComponent(s)).join('/');
  return allowed.some((re) => re.test(p)) ? p : null;
}

export async function GET(request: Request, { params }: { params: { path: string[] } }) {
  const p = target(params, GET_PATHS);
  if (!p) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`/finance/chapa/${p}${q ? `?${q}` : ''}`, { headers: applicantEmailHeader(request) }, request);
}

export async function POST(request: Request, { params }: { params: { path: string[] } }) {
  const p = target(params, POST_PATHS);
  if (!p) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  return proxyApiResponse(
    `/finance/chapa/${p}`,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json', ...applicantEmailHeader(request) },
      body: await request.text(),
    },
    request,
  );
}
