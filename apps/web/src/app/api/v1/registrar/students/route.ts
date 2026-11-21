import { NextResponse } from 'next/server';
import { INITIAL_REGISTRAR_STUDENTS } from '@/lib/registrar-data';

/**
 * GET /api/v1/registrar/students
 * Returns master student registration roster (MOD-04) with IC-01 permanent student IDs.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const grade = searchParams.get('grade');
    const status = searchParams.get('status');

    let result = INITIAL_REGISTRAR_STUDENTS;

    if (grade && grade !== 'ALL') {
      result = result.filter((s) => s.grade === grade);
    }
    if (status && status !== 'ALL') {
      result = result.filter((s) => s.enrollmentStatus === status);
    }

    return NextResponse.json({
      success: true,
      data: {
        total: result.length,
        students: result,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to retrieve students roster' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/v1/registrar/students
 * Handles enrollment state transitions (ACTIVATE UC-13, TRANSFER_OUT WF-18, WITHDRAW).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { studentCode, action } = body;

    if (!studentCode || !action) {
      return NextResponse.json(
        { success: false, error: 'studentCode and action are required' },
        { status: 400 }
      );
    }

    const validActions = ['ACTIVATE', 'TRANSFER_OUT', 'WITHDRAW'];
    if (!validActions.includes(action)) {
      return NextResponse.json(
        { success: false, error: `Invalid action. Permitted: ${validActions.join(', ')}` },
        { status: 400 }
      );
    }

    const nextStatus =
      action === 'ACTIVATE' ? 'Active' : action === 'TRANSFER_OUT' ? 'TransferredOut' : 'Withdrawn';

    return NextResponse.json({
      success: true,
      message: `Enrollment status for ${studentCode} updated to ${nextStatus}.`,
      data: {
        studentCode,
        action,
        newStatus: nextStatus,
        auditedBy: 'Meseret Berhanu Kassa · Registrar (ACT-04)',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to update student enrollment' },
      { status: 500 }
    );
  }
}
