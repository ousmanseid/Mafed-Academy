import { NextResponse } from 'next/server';
import { INITIAL_ACADEMIC_TERMS } from '@/lib/admin-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_ACADEMIC_TERMS,
    total: INITIAL_ACADEMIC_TERMS.length,
  });
}

/**
 * MOD-01: Academic calendar and term milestone handler
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { termCode, termName, academicYearEthiopic, academicYearGregorian, startDate, endDate, examStartDate, examEndDate } = body;

    if (!termCode || !termName || !startDate || !endDate) {
      return NextResponse.json(
        { success: false, message: 'termCode, termName, startDate, and endDate are mandatory.' },
        { status: 400 }
      );
    }

    const newTerm = {
      id: `term-${Date.now()}`,
      termCode,
      termName,
      academicYearEthiopic: academicYearEthiopic || '2017 E.C.',
      academicYearGregorian: academicYearGregorian || '2025/2026',
      startDate,
      endDate,
      examStartDate: examStartDate || startDate,
      examEndDate: examEndDate || endDate,
      status: 'UPCOMING',
      currentWeek: 0,
      totalWeeks: 18,
    };

    return NextResponse.json({
      success: true,
      message: `Academic term ${termCode} configured in the 2017 E.C. calendar.`,
      data: newTerm,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing academic calendar.' },
      { status: 500 }
    );
  }
}
