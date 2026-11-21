import { NextResponse } from 'next/server';
import { INITIAL_MODERATION_BATCHES } from '@/lib/depthead-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_MODERATION_BATCHES,
    total: INITIAL_MODERATION_BATCHES.length,
  });
}

/**
 * WF-06 / BR-005 / IC-05: Department Head mark batch moderation endpoint
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { batchId, decision, moderatorNotes, moderatedBy } = body;

    if (!batchId || !decision) {
      return NextResponse.json(
        {
          success: false,
          message: 'batchId and decision (VERIFIED | RETURNED_FOR_REVISION) are mandatory.',
        },
        { status: 400 }
      );
    }

    if (decision !== 'VERIFIED' && decision !== 'RETURNED_FOR_REVISION') {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid decision. Must be VERIFIED or RETURNED_FOR_REVISION.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        decision === 'VERIFIED'
          ? `Mark batch ${batchId} certified and forwarded to Head of Grade (BR-005).`
          : `Mark batch ${batchId} returned to instructor for assessment revision.`,
      data: {
        batchId,
        status: decision,
        moderatedAt: new Date().toISOString(),
        moderatedBy: moderatedBy || 'Samuel Mengistu Wolde (ACT-09)',
        moderatorNotes:
          moderatorNotes ||
          (decision === 'VERIFIED'
            ? 'Score distribution complies with Gaussian curve and 20/30/50 weighting standard.'
            : 'Weighting discrepancies detected. Please adjust Continuous Assessment marks.'),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing mark batch moderation.' },
      { status: 500 }
    );
  }
}
