import { NextResponse } from 'next/server';
import { INITIAL_ATTENDANCE_INTERVENTIONS } from '@/lib/gradehead-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_ATTENDANCE_INTERVENTIONS,
    total: INITIAL_ATTENDANCE_INTERVENTIONS.length,
  });
}

/**
 * MOD-05 / BR-010: Chronic absenteeism triage & summons handler
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, interventionId, studentName, studentId, section, totalAbsences, unexcusedAbsences, guardianName, guardianPhone, triggerReason, status } = body;

    if (action === 'FLAG_INTERVENTION') {
      if (!studentName || !guardianName) {
        return NextResponse.json(
          { success: false, message: 'studentName and guardianName are mandatory.' },
          { status: 400 }
        );
      }

      const absences = Number(totalAbsences) || 6;
      const unexcused = Number(unexcusedAbsences) || 4;
      const ratePct = Math.round((absences / 60) * 100 * 10) / 10;

      const newIntervention = {
        id: `att-${Date.now()}`,
        studentId: studentId || 'STD-2024-XXXX',
        studentName,
        section: section || '11-A',
        totalAbsences: absences,
        unexcusedAbsences: unexcused,
        absenceRatePct: ratePct,
        triggerReason: triggerReason || '>15% Absence threshold exceeded (BR-010)',
        guardianName,
        guardianPhone: guardianPhone || '+251 91 123 4567',
        interventionStatus: 'PENDING_SUMMONS',
        flaggedDate: new Date().toISOString().split('T')[0] ?? '',
      };

      return NextResponse.json({
        success: true,
        message: `Attendance intervention registered for ${studentName} under BR-010.`,
        data: newIntervention,
      });
    }

    if (action === 'UPDATE_STATUS') {
      if (!interventionId || !status) {
        return NextResponse.json(
          { success: false, message: 'interventionId and status are mandatory.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Intervention ${interventionId} status updated to ${status}.`,
        data: {
          interventionId,
          status,
          updatedAt: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid action. Supported: FLAG_INTERVENTION, UPDATE_STATUS.' },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing attendance intervention.' },
      { status: 500 }
    );
  }
}
