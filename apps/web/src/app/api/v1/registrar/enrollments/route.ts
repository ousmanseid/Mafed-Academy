import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';
import { emailService } from '@/lib/server/email-service';

export async function GET() {
  try {
    const applications = workflowEngine.getApplications({
      status: 'Finance Approved — Awaiting Registration',
    });

    return NextResponse.json({
      success: true,
      total: applications.length,
      data: applications,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to list pending enrollments' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      applicationNumber,
      registrarName,
      academicYear,
      confirmedGrade,
      confirmedSection,
      officialStudentId,
      priorAcademicTranscripts,
    } = body;

    if (!applicationNumber || !confirmedGrade || !confirmedSection) {
      return NextResponse.json(
        {
          success: false,
          error: 'applicationNumber, confirmedGrade, and confirmedSection are mandatory.',
        },
        { status: 400 }
      );
    }

    const result = workflowEngine.registrarConfirmEnrollment(applicationNumber, {
      registrarName: registrarName || 'Meseret Berhanu Kassa (ACT-04)',
      academicYear: academicYear || '2017 E.C. (2026/2027)',
      confirmedGrade,
      confirmedSection,
      officialStudentId,
      priorAcademicTranscripts,
    });

    const emailResult = await emailService.sendStudentAccountCreatedEmail({
      studentFullName: result.studentMaster.fullName,
      recipientEmail: result.studentMaster.guardianEmail,
      studentId: result.studentMaster.studentId,
      username: result.accountUsername,
      temporaryPassword: result.temporaryPassword,
      grade: result.studentMaster.currentGrade,
      section: result.studentMaster.currentSection,
    });

    return NextResponse.json({
      success: true,
      message: `Student officially enrolled with ID ${result.studentMaster.studentId}. Login credentials created: ${result.accountUsername}`,
      data: {
        application: result.application,
        studentMaster: result.studentMaster,
        accountUsername: result.accountUsername,
        temporaryPassword: result.temporaryPassword,
        activationToken: result.activationToken,
        activationUrl: result.activationUrl,
        accountCreated: true,
        emailSent: emailResult.success,
        emailStatus: emailResult.status,
        emailError: emailResult.error,
        recipientEmail: result.studentMaster.guardianEmail,
        loginInstructions: `Log in at /login with username "${result.accountUsername}" and temporary password "${result.temporaryPassword}".`,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to confirm registration and mint credentials' },
      { status: 500 }
    );
  }
}
