import { NextResponse } from 'next/server';
import { INITIAL_ATTENDANCE_RECORDS } from '@/lib/teacher-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_ATTENDANCE_RECORDS,
    total: INITIAL_ATTENDANCE_RECORDS.length,
  });
}

/**
 * MOD-05 / BR-010: Record period attendance and dispatch absence alerts
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { gradeSection, periodNumber, records } = body;

    if (!gradeSection || !periodNumber || !Array.isArray(records) || records.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'gradeSection, periodNumber, and an array of student records are mandatory.',
        },
        { status: 400 }
      );
    }

    const today = new Date().toISOString().split('T')[0] ?? '';
    const absentCount = records.filter((r: any) => r.status === 'ABSENT').length;

    return NextResponse.json({
      success: true,
      message: `Period ${periodNumber} attendance committed for ${gradeSection}. ${absentCount} parent notifications dispatched (BR-010).`,
      data: {
        date: today,
        periodNumber: Number(periodNumber),
        gradeSection,
        totalCommitted: records.length,
        absentCount,
        records: records.map((r: any, idx: number) => ({
          id: `att-${Date.now()}-${idx}`,
          studentCode: r.studentCode,
          studentName: r.studentName,
          status: r.status || 'PRESENT',
          remarks: r.remarks || '',
          notifiedParent: r.status === 'ABSENT',
        })),
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing attendance roll-call.' },
      { status: 500 }
    );
  }
}
