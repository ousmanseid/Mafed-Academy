import { NextResponse } from 'next/server';
import { INITIAL_BOARD_RESOLUTIONS, BoardResolutionItem } from '@/lib/board-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_BOARD_RESOLUTIONS,
    total: INITIAL_BOARD_RESOLUTIONS.length,
    ratifiedCount: INITIAL_BOARD_RESOLUTIONS.filter((r) => r.status === 'RATIFIED').length,
    underReviewCount: INITIAL_BOARD_RESOLUTIONS.filter((r) => r.status === 'UNDER_REVIEW').length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, resolutionId, vote, title, category, sponsor, summary } = body;

    if (action === 'VOTE') {
      if (!resolutionId || !vote) {
        return NextResponse.json({ success: false, message: 'resolutionId and vote (FOR|AGAINST|ABSTAIN) are required.' }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: `Vote (${vote}) recorded on Board Resolution ${resolutionId}.`,
        data: {
          resolutionId,
          vote,
          timestamp: new Date().toISOString(),
        },
      });
    }

    // Default action: PROPOSE_RESOLUTION
    if (!title || !category || !summary) {
      return NextResponse.json({ success: false, message: 'title, category, and summary are required.' }, { status: 400 });
    }

    const newRes: BoardResolutionItem = {
      id: `RES-2026-00${Math.floor(5 + Math.random() * 90)}`,
      title,
      category,
      sponsor: sponsor || 'Ato Kassahun Belayneh (Trustee)',
      dateProposed: new Date().toISOString().slice(0, 10),
      status: 'UNDER_REVIEW',
      votesInFavor: 1,
      votesAgainst: 0,
      abstentions: 0,
      effectiveDate: 'Upon Ratification',
      summary,
    };

    return NextResponse.json({
      success: true,
      message: `Board Resolution ${newRes.id} introduced to active docket for quorum deliberation.`,
      data: newRes,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
