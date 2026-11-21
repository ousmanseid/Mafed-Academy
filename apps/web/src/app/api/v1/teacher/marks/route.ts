import { NextResponse } from 'next/server';
import { INITIAL_GRADEBOOK_ENTRIES } from '@/lib/teacher-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_GRADEBOOK_ENTRIES,
    total: INITIAL_GRADEBOOK_ENTRIES.length,
  });
}

/**
 * MOD-08 / BR-004 / BR-005: Update marks or submit batch to Department Head for moderation
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, gradeSection, studentCode, assignmentScore, midtermScore, finalExamScore } = body;

    if (action === 'SUBMIT_BATCH') {
      if (!gradeSection) {
        return NextResponse.json(
          { success: false, message: 'gradeSection is required for batch submission.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Gradebook batch for ${gradeSection} submitted to Department Head for moderation (BR-005).`,
        data: {
          gradeSection,
          moderationStatus: 'SUBMITTED_TO_DEPT_HEAD',
          submittedAt: new Date().toISOString(),
          sealed: true,
        },
      });
    }

    if (!studentCode || assignmentScore === undefined || midtermScore === undefined || finalExamScore === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: 'studentCode, assignmentScore, midtermScore, and finalExamScore are required.',
        },
        { status: 400 }
      );
    }

    const total = Number(assignmentScore) + Number(midtermScore) + Number(finalExamScore);
    let letter = 'F';
    if (total >= 90) letter = 'A+';
    else if (total >= 85) letter = 'A';
    else if (total >= 80) letter = 'A-';
    else if (total >= 75) letter = 'B+';
    else if (total >= 70) letter = 'B';
    else if (total >= 60) letter = 'C';
    else if (total >= 50) letter = 'D';

    return NextResponse.json({
      success: true,
      message: `Assessment scores for ${studentCode} recorded successfully (BR-004).`,
      data: {
        studentCode,
        assignmentScore: Number(assignmentScore),
        midtermScore: Number(midtermScore),
        finalExamScore: Number(finalExamScore),
        totalScore: total,
        letterGrade: letter,
        moderationStatus: 'DRAFT',
        lastUpdated: new Date().toISOString().split('T')[0] ?? '',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing assessment scores.' },
      { status: 500 }
    );
  }
}
