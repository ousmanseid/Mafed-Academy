import { NextResponse } from 'next/server';

/**
 * ZERO-MOCK: no authoritative backend endpoint exists for student coursework
 * assignments yet. This route intentionally returns 501 instead of serving
 * fixture data.
 */
function notConnected() {
  return NextResponse.json(
    { message: 'Not yet connected to a live backend', data: [] },
    { status: 501 }
  );
}

export async function GET() {
  return notConnected();
}

export async function POST() {
  return notConnected();
}
