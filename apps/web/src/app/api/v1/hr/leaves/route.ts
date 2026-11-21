import { NextResponse } from 'next/server';
import { INITIAL_LEAVE_REQUESTS } from '@/lib/hr-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_LEAVE_REQUESTS,
    total: INITIAL_LEAVE_REQUESTS.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { leaveRef, decision, reason, decidedBy } = body;

    if (!leaveRef || !decision) {
      return NextResponse.json(
        { success: false, message: 'leaveRef and decision are required.' },
        { status: 400 }
      );
    }

    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      return NextResponse.json(
        { success: false, message: 'decision must be APPROVED or REJECTED.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Leave request ${leaveRef} has been ${decision}.`,
      data: {
        leaveRef,
        status: decision,
        reason: decision === 'REJECTED' ? reason || 'Denied by HR' : undefined,
        decidedBy: decidedBy || 'Selamawit Desta Legesse',
        decisionDate: new Date().toISOString().split('T')[0],
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
