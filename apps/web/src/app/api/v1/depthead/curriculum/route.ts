import { NextResponse } from 'next/server';
import { INITIAL_CURRICULUM_SYLLABI } from '@/lib/depthead-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_CURRICULUM_SYLLABI,
    total: INITIAL_CURRICULUM_SYLLABI.length,
  });
}

/**
 * MOD-06: Update syllabus completion progress
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { syllabusId, completedUnits } = body;

    if (!syllabusId || completedUnits === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: 'syllabusId and completedUnits are mandatory.',
        },
        { status: 400 }
      );
    }

    const units = Number(completedUnits);
    const target = INITIAL_CURRICULUM_SYLLABI.find((s) => s.id === syllabusId);
    const total = target ? target.totalUnits : 8;
    const coverage = Math.round((units / total) * 100);

    return NextResponse.json({
      success: true,
      message: `Syllabus ${syllabusId} progress updated to ${coverage}% (${units}/${total} units).`,
      data: {
        syllabusId,
        completedUnits: units,
        coveragePct: coverage,
        status: coverage >= 50 ? 'ON_TRACK' : 'BEHIND_SCHEDULE',
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error updating syllabus progress.' },
      { status: 500 }
    );
  }
}
