import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { applicantId, outcome, decisionReason, decidedBy } = body;

    if (!applicantId || !outcome) {
      return NextResponse.json(
        { success: false, message: 'applicantId and outcome are required.' },
        { status: 400 }
      );
    }

    if (outcome !== 'Accepted' && outcome !== 'WaitingList' && outcome !== 'Rejected') {
      return NextResponse.json(
        { success: false, message: 'outcome must be Accepted, WaitingList, or Rejected.' },
        { status: 400 }
      );
    }

    // UAT-01: Rejection requires a mandatory recorded reason
    if (outcome === 'Rejected' && !decisionReason) {
      return NextResponse.json(
        { success: false, message: 'Mandatory Rule UAT-01: An official rejection reason must be recorded.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Admission decision ${outcome} recorded for candidate ${applicantId}.`,
      data: {
        applicantId,
        outcome,
        status: outcome === 'Accepted' ? 'OfferExtended' : outcome === 'WaitingList' ? 'WaitingList' : 'Rejected',
        decisionReason: decisionReason || (outcome === 'Accepted' ? 'Academic eligibility and capacity confirmed.' : undefined),
        decidedBy: decidedBy || 'Officer not identified',
        decidedAt: new Date().toISOString().split('T')[0],
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
