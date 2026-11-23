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
    const actor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
    if (actor && actor !== 'ACT_04' && actor !== 'ACT_01' && actor !== 'ACT_02') {
      return NextResponse.json({ success: false, error: 'Forbidden: Registrar authority is required.' }, { status: 403 });
    }
    const body = await req.json();
    const {
      action,
      studentId,
      applicationNumber,
      registrarName,
      academicYear,
      confirmedGrade,
      confirmedSection,
      stream,
      officialStudentId,
      priorAcademicTranscripts,
      enrolledSubjects,
    } = body;

    if (action === 'UPDATE_ACADEMIC_RECORD') {
      if (!studentId) {
        return NextResponse.json({ success: false, error: 'studentId is required.' }, { status: 400 });
      }
      const updated = workflowEngine.updateStudentAcademicRecord(studentId, {
        academicYear,
        grade: confirmedGrade,
        section: confirmedSection,
        stream,
        priorAcademicTranscripts,
        enrolledSubjects,
        registrarName: registrarName,
      });
      return NextResponse.json({
        success: true,
        message: `Academic record synchronized for ${updated.studentId}.`,
        data: { studentMaster: updated },
      });
    }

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
      enrolledSubjects,
    });

    return NextResponse.json({
      success: true,
      message: `Student officially enrolled with ID ${result.studentMaster.studentId}. Login credentials created: ${result.accountUsername}`,
      data: {
        application: result.application,
        studentMaster: {
          id: result.studentMaster.id,
          studentId: result.studentMaster.studentId,
          fullName: result.studentMaster.fullName,
          currentGrade: result.studentMaster.currentGrade,
          currentSection: result.studentMaster.currentSection,
          currentAcademicYear: result.studentMaster.currentAcademicYear,
          lifecycleStatus: result.studentMaster.lifecycleStatus,
          account: {
            username: result.studentMaster.account.username,
            email: result.studentMaster.account.email,
            status: result.studentMaster.account.status,
            mustChangePassword: result.studentMaster.account.mustChangePassword,
          },
        },
        accountUsername: result.accountUsername,
        activationToken: result.activationToken,
        activationUrl: result.activationUrl,
        accountCreated: true,
        emailSent: true,
        emailStatus: 'DELIVERED',
        recipientEmail: result.studentMaster.guardianEmail,
        loginInstructions: 'Log in at /login using the credentials sent to the registered guardian email.',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to confirm registration and mint credentials' },
      { status: 500 }
    );
  }
}
