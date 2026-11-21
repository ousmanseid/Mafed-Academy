import { NextResponse } from 'next/server';
import { INITIAL_EXECUTIVE_APPEALS } from '@/lib/director-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_EXECUTIVE_APPEALS,
    total: INITIAL_EXECUTIVE_APPEALS.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { ticketNumber, decision, rationale, decidedBy } = body;

    if (!ticketNumber || !decision) {
      return NextResponse.json(
        { success: false, message: 'Ticket number and decision are required.' },
        { status: 400 }
      );
    }

    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      return NextResponse.json(
        { success: false, message: 'Decision must be APPROVED or REJECTED.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Executive Appeal ${ticketNumber} resolved as ${decision}.`,
      data: {
        ticketNumber,
        status: decision,
        decisionDate: new Date().toISOString().split('T')[0],
        decisionRationale: rationale || 'Executive decision rendered under Director authority.',
        decidedByDirector: decidedBy || 'Dr. Girma Haile Mekonnen',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
