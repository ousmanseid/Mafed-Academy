import { NextResponse } from 'next/server';
import { INITIAL_EXPULSION_CASES, ExpulsionEscalationCase } from '@/lib/board-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_EXPULSION_CASES,
    total: INITIAL_EXPULSION_CASES.length,
    pendingCount: INITIAL_EXPULSION_CASES.filter((c) => c.boardDecision === 'PENDING_RATIFICATION').length,
    ratifiedCount: INITIAL_EXPULSION_CASES.filter((c) => c.boardDecision === 'RATIFIED_EXPULSION').length,
  });
}

/**
 * Statutory Expulsion Ratification Endpoint
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { caseId, decision, ratifiedBy } = body;

    if (!caseId || !decision) {
      return NextResponse.json(
        { success: false, message: 'caseId and decision (RATIFIED_EXPULSION | COMMUTED_TO_SUSPENSION | DISMISSED) are required.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Board determination recorded for Expulsion Case ${caseId}: ${decision}. Statutory order issued.`,
      data: {
        caseId,
        boardDecision: decision,
        ratifiedBy: ratifiedBy || 'Ato Kassahun Belayneh (Chairman & Governance Panel)',
        ratificationDate: new Date().toISOString().slice(0, 10),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
