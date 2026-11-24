import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { docId, decision, rejectionReason, verifiedBy } = body;

    if (!docId || !decision) {
      return NextResponse.json(
        { success: false, message: 'docId and decision are required.' },
        { status: 400 }
      );
    }

    if (decision !== 'Verified' && decision !== 'Rejected') {
      return NextResponse.json(
        { success: false, message: 'decision must be Verified or Rejected.' },
        { status: 400 }
      );
    }

    if (decision === 'Rejected' && !rejectionReason) {
      return NextResponse.json(
        { success: false, message: 'Mandatory rejection reason required when rejecting a document (UC-06).' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Document ${docId} processed as ${decision}.`,
      data: {
        docId,
        status: decision,
        rejectionReason: decision === 'Rejected' ? rejectionReason : undefined,
        verifiedBy: verifiedBy || 'Officer not identified',
        verifiedAt: new Date().toISOString().split('T')[0],
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
