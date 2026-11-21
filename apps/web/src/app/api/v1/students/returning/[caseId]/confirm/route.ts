import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

interface RouteContext {
  params: Promise<{ caseId: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const { caseId } = await context.params;
    const body = await req.json();
    const { registrarName, confirmedSection } = body;

    if (!confirmedSection) {
      return NextResponse.json(
        { success: false, error: 'confirmedSection is required (e.g. "Section 10-A").' },
        { status: 400 }
      );
    }

    const result = workflowEngine.registrarConfirmReturningStudentEnrollment(caseId, {
      registrarName: registrarName || 'Meseret Berhanu Kassa (ACT-04)',
      confirmedSection,
    });

    return NextResponse.json({
      success: true,
      message: `Returning student ${result.student.fullName} (${result.student.studentId}) successfully enrolled in ${result.student.currentGrade} (${confirmedSection}) for ${result.student.currentAcademicYear}. Existing login credentials preserved.`,
      data: result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to confirm returning student enrollment' },
      { status: 500 }
    );
  }
}
