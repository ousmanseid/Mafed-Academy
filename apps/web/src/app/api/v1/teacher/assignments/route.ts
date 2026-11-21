import { NextResponse } from 'next/server';
import { INITIAL_TEACHER_ASSIGNMENTS } from '@/lib/teacher-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_TEACHER_ASSIGNMENTS,
    total: INITIAL_TEACHER_ASSIGNMENTS.length,
  });
}

/**
 * MOD-07: Create new student coursework assignment
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { title, gradeSection, subject, maxScore, dueDate, description } = body;

    if (!title || !gradeSection || !subject || !maxScore || !dueDate) {
      return NextResponse.json(
        {
          success: false,
          message: 'title, gradeSection, subject, maxScore, and dueDate are mandatory.',
        },
        { status: 400 }
      );
    }

    const randNum = Math.floor(100 + Math.random() * 900);
    const assignmentCode = `ASN-2026-M${randNum}`;

    return NextResponse.json({
      success: true,
      message: `Assignment ${assignmentCode} published to ${gradeSection} (MOD-07).`,
      data: {
        id: `asn-${Date.now()}`,
        assignmentCode,
        title,
        gradeSection,
        subject,
        maxScore: Number(maxScore),
        dueDate,
        assignedDate: new Date().toISOString().split('T')[0] ?? '',
        status: 'ACTIVE',
        submissionCount: 0,
        totalStudents: 32,
        description: description || '',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error creating coursework assignment.' },
      { status: 500 }
    );
  }
}
