import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { identifier } = body;

    if (!identifier) {
      return NextResponse.json(
        { success: false, error: 'Student identifier (studentId, username, or email) is required.' },
        { status: 400 }
      );
    }

    const result = await workflowEngine.resendStudentCredentials(identifier);

    return NextResponse.json({
      success: true,
      message: `Login credentials email re-dispatched for ${result.studentMaster.fullName} to ${result.recipientEmail}.`,
      data: {
        studentId: result.studentMaster.studentId,
        fullName: result.studentMaster.fullName,
        username: result.studentMaster.account.username,
        temporaryPassword: result.temporaryPassword,
        recipientEmail: result.recipientEmail,
        emailSent: result.emailSent,
        emailStatus: result.emailStatus,
        emailError: result.emailError,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to resend credentials' },
      { status: 500 }
    );
  }
}
