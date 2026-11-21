import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || '';
    const status = searchParams.get('status') || undefined;

    if (query) {
      const matchedStudents = workflowEngine.searchPreviousStudents(query);
      return NextResponse.json({
        success: true,
        type: 'SEARCH_RESULTS',
        total: matchedStudents.length,
        data: matchedStudents,
      });
    }

    const cases = workflowEngine.getReturningCases({ status });
    return NextResponse.json({
      success: true,
      type: 'RETURNING_CASES',
      total: cases.length,
      data: cases,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to search previous students' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { studentId, targetAcademicYear, targetGrade, initiatedBy } = body;

    if (!studentId || !targetGrade) {
      return NextResponse.json(
        { success: false, error: 'studentId and targetGrade are required.' },
        { status: 400 }
      );
    }

    const returningCase = workflowEngine.initiateReturningStudentRollForward(
      studentId,
      targetAcademicYear || '2017 E.C. (2026/2027)',
      targetGrade,
      initiatedBy || 'Meseret Berhanu Kassa (ACT-04)'
    );

    return NextResponse.json({
      success: true,
      message: `Returning student case ${returningCase.caseId} opened for ${returningCase.studentName}. Transferred to Finance for 1-month tuition payment.`,
      data: returningCase,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to initiate returning student case' },
      { status: 500 }
    );
  }
}
