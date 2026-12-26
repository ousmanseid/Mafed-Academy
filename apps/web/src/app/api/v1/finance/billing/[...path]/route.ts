/**
 * Finance billing desk BFF: tariffs -> fee assignment -> invoices. Only the listed API paths are
 * proxied; the API enforces roles (Finance / Director / Admin) and computes every amount.
 */
import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';

/** [path pattern, API path builder] */
const GET_ROUTES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^reference$/, () => '/finance/billing/reference'],
  [/^tariffs$/, () => '/finance/billing/tariffs'],
  [new RegExp(`^tariffs/(${UUID})/history$`), (m) => `/finance/billing/tariffs/${m[1]}/history`],
  [/^enrollments$/, () => '/finance/billing/enrollments'],
  [new RegExp(`^enrollments/(${UUID})/fees$`), (m) => `/finance/billing/enrollments/${m[1]}/fees`],
  [/^invoices$/, () => '/finance/billing/invoices'],
  [new RegExp(`^invoices/(${UUID})$`), (m) => `/finance/billing/invoices/${m[1]}`],
  [/^summary$/, () => '/finance/billing/summary'],
  [/^integrity$/, () => '/finance/billing/integrity'],
  [/^report$/, () => '/finance/billing/report'],
  [/^reminders$/, () => '/finance/billing/reminders'],
  [/^refunds$/, () => '/finance/refunds'],
  [/^adjustments$/, () => '/finance/adjustments'],
  [/^payments$/, () => '/finance/payments'],
];

const POST_ROUTES: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^fees$/, () => '/finance/billing/fees'],
  [/^fee-versions\/propose$/, () => '/finance/fee-versions/propose'],
  [new RegExp(`^fee-versions/(${UUID})/submit$`), (m) => `/finance/fee-versions/${m[1]}/submit`],
  [new RegExp(`^fee-versions/(${UUID})/approve$`), (m) => `/finance/fee-versions/${m[1]}/approve`],
  [new RegExp(`^fee-versions/(${UUID})/reject$`), (m) => `/finance/fee-versions/${m[1]}/reject`],
  [/^fee-items$/, () => '/finance/fee-items'],
  [new RegExp(`^fee-items/(${UUID})/delete$`), (m) => `/finance/billing/fee-items/${m[1]}/delete`],
  [new RegExp(`^fee-items/(${UUID})/update$`), (m) => `/finance/billing/fee-items/${m[1]}/update`],
  [new RegExp(`^fee-items/(${UUID})/revise$`), (m) => `/finance/billing/fee-items/${m[1]}/revise`],
  [new RegExp(`^fee-items/(${UUID})/withdraw$`), (m) => `/finance/billing/fee-items/${m[1]}/withdraw`],
  [new RegExp(`^tariffs/(${UUID})/delete$`), (m) => `/finance/billing/tariffs/${m[1]}/delete`],
  [/^integrity\/resolve$/, () => '/finance/billing/integrity/resolve'],
  [new RegExp(`^tariffs/(${UUID})/deactivate$`), (m) => `/finance/billing/tariffs/${m[1]}/deactivate`],
  [/^assign$/, () => '/finance/billing/assign'],
  [/^reminders\/switch$/, () => '/finance/billing/reminders/switch'],
  [/^generate$/, () => '/finance/billing/generate'],
  [new RegExp(`^invoices/(${UUID})/cancel$`), (m) => `/finance/billing/invoices/${m[1]}/cancel`],
  [/^adjustments$/, () => '/finance/adjustments'],
  [new RegExp(`^invoices/(${UUID})/payments$`), (m) => `/finance/billing/invoices/${m[1]}/payments`],
  [/^refunds\/request$/, () => '/finance/refunds/request'],
  [/^refunds\/review$/, () => '/finance/refunds/review'],
  [/^refunds\/process$/, () => '/finance/refunds/process'],
];

function resolve(params: { path: string[] }, routes: typeof GET_ROUTES): string | null {
  const p = (params.path || []).join('/');
  if (!/^[A-Za-z0-9/-]{1,200}$/.test(p)) return null;
  for (const [re, build] of routes) {
    const m = p.match(re);
    if (m) return build(m);
  }
  return null;
}

export async function GET(request: Request, { params }: { params: { path: string[] } }) {
  const target = resolve(params, GET_ROUTES);
  if (!target) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  const q = new URL(request.url).searchParams.toString();
  return proxyApiResponse(`${target}${q ? `?${q}` : ''}`, { cache: 'no-store' }, request);
}

export async function POST(request: Request, { params }: { params: { path: string[] } }) {
  const target = resolve(params, POST_ROUTES);
  if (!target) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  return proxyApiResponse(
    target,
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
