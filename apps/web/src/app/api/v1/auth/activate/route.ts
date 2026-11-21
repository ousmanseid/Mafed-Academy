import { NextResponse } from 'next/server';
import { emailService } from '@/lib/server/email-service';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get('token');

    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Activation token is required.' },
        { status: 400 }
      );
    }

    const verification = emailService.verifyActivationToken(token);
    if (!verification.valid || !verification.record) {
      return NextResponse.json(
        { success: false, error: verification.reason || 'Invalid or expired activation link.' },
        { status: 400 }
      );
    }

    const student = workflowEngine.getStudentById(verification.record.studentId);

    return NextResponse.json({
      success: true,
      data: {
        token,
        studentId: verification.record.studentId,
        studentFullName: verification.record.studentFullName,
        username: verification.record.username,
        grade: verification.record.grade,
        section: verification.record.section,
        academicYear: verification.record.academicYear,
        recipientEmail: verification.record.recipientEmail,
        isAlreadyActive: student ? !student.account.mustChangePassword : false,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to verify activation token' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { token, password, confirmPassword } = body;

    if (!token || !password) {
      return NextResponse.json(
        { success: false, error: 'Token and new password are required.' },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { success: false, error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    if (confirmPassword && password !== confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'Password confirmation does not match.' },
        { status: 400 }
      );
    }

    const result = workflowEngine.activateStudentAccount(token, password);

    return NextResponse.json({
      success: true,
      message: `Account activated successfully for ${result.studentName}. You may now log in with username "${result.username}".`,
      data: result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to activate student account' },
      { status: 400 }
    );
  }
}
