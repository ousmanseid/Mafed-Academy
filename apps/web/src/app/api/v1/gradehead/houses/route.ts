import { NextResponse } from 'next/server';
import { INITIAL_HOUSE_POINTS } from '@/lib/gradehead-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_HOUSE_POINTS,
    total: INITIAL_HOUSE_POINTS.length,
  });
}

/**
 * MOD-13: House points management endpoint
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { houseId, pointsDelta, reason, awardedBy } = body;

    if (!houseId || pointsDelta === undefined || !reason) {
      return NextResponse.json(
        { success: false, message: 'houseId, pointsDelta, and reason are mandatory.' },
        { status: 400 }
      );
    }

    const house = INITIAL_HOUSE_POINTS.find((h) => h.houseId === houseId);
    if (!house) {
      return NextResponse.json(
        { success: false, message: `House with ID ${houseId} not found.` },
        { status: 404 }
      );
    }

    const delta = Number(pointsDelta);
    const updatedTotal = house.totalPoints + delta;

    return NextResponse.json({
      success: true,
      message: `${delta >= 0 ? '+' : ''}${delta} points awarded to House ${house.houseName}.`,
      data: {
        houseId,
        houseName: house.houseName,
        pointsDelta: delta,
        newTotalPoints: updatedTotal,
        reason,
        awardedBy: awardedBy || 'Bethlehem Assefa Tefera (Head of Grade 11)',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing house points.' },
      { status: 500 }
    );
  }
}
