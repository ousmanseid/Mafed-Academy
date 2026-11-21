import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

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
        loginInstructions: `Log in at /login with username "${result.accountUsername}" or activate account at ${result.activationUrl}.`,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to confirm registration and mint credentials' },
      { status: 500 }
    );
  }
}
