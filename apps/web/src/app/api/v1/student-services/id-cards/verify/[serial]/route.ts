import { NextResponse } from 'next/server';
import { forwardedClientIp } from '@/lib/server/client-ip';

const API_BASE_URL =
  process.env.API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api/v1';

/**
 * Public digital student ID verification proxy.
 * Reads the live digital_id_card record from the centralized database via the API.
 */
export async function GET(
  req: Request,
  { params }: { params: { serial: string } }
) {
  const serial = String(params.serial || '').trim();
  if (!serial) {
    return NextResponse.json({ valid: false, message: 'Card serial is required.' }, { status: 400 });
  }

  const clientIp = forwardedClientIp(req.headers.get('x-forwarded-for')) ?? 'unknown';
  try {
    const upstream = await fetch(
      `${API_BASE_URL}/student-services/id-cards/verify/${encodeURIComponent(serial)}`,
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
          'Verification service is currently unavailable. Please try again or contact the Registrar Office.',
      },
      { status: 503 }
    );
  }
}
