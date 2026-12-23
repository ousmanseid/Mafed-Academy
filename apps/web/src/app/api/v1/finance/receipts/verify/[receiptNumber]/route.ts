import { NextResponse } from 'next/server';
import { forwardedClientIp } from '@/lib/server/client-ip';

const API_BASE_URL =
  process.env.API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api/v1';

/**
 * Public receipt verification proxy.
 * The response comes exclusively from the Finance service in the NestJS API,
 * which reads the verified receipt ledger from PostgreSQL (IC-13).
 */
export async function GET(
  req: Request,
  { params }: { params: { receiptNumber: string } }
) {
  const receiptNumber = String(params.receiptNumber || '').trim();
  if (!receiptNumber) {
    return NextResponse.json({ valid: false, message: 'Receipt number is required.' }, { status: 400 });
  }

  // QR seal code: unlocks payer name and amount (the receipt number alone does not).
  const vfy = (new URL(req.url).searchParams.get('vfy') || '').trim().slice(0, 64);
  const clientIp = forwardedClientIp(req.headers.get('x-forwarded-for')) ?? 'unknown';
  try {
    const upstream = await fetch(
      `${API_BASE_URL}/finance/receipts/verify/${encodeURIComponent(receiptNumber)}${vfy ? `?vfy=${encodeURIComponent(vfy)}` : ''}`,
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
        headers: { 'x-forwarded-for': clientIp },
      }
    );
    const data = await upstream.json().catch(() => ({ valid: false, message: 'Invalid verification response.' }));
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    return NextResponse.json(
      {
        valid: false,
        message:
          'Verification service is currently unavailable. Please try again or contact the Finance Office.',
      },
      { status: 503 }
    );
  }
}
