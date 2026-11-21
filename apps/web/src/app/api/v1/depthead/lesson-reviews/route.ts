import { NextResponse } from 'next/server';
import { INITIAL_LESSON_PLAN_REVIEWS } from '@/lib/depthead-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_LESSON_PLAN_REVIEWS,
    total: INITIAL_LESSON_PLAN_REVIEWS.length,
  });
}

/**
 * MOD-06: Lesson plan quality review endpoint
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { planId, decision, feedbackNotes } = body;

    if (!planId || !decision) {
      return NextResponse.json(
        {
          success: false,
          message: 'planId and decision (APPROVED | NEEDS_REVISION) are mandatory.',
        },
        { status: 400 }
      );
    }

    if (decision !== 'APPROVED' && decision !== 'NEEDS_REVISION') {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid decision. Must be APPROVED or NEEDS_REVISION.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Lesson plan ${planId} marked as ${decision}.`,
      data: {
        planId,
        status: decision,
        feedbackNotes:
          feedbackNotes ||
          (decision === 'APPROVED'
            ? 'Complies with Ethiopian MOE curriculum framework.'
            : 'Revision required on instructional pacing.'),
        reviewedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing lesson plan review.' },
      { status: 500 }
    );
  }
}
