import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';
import { emailService } from '@/lib/server/email-service';

export async function POST(req: Request) {
  try {
    const actor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
    if (actor && actor !== 'ACT_04' && actor !== 'ACT_01' && actor !== 'ACT_02') {
      return NextResponse.json({ success: false, error: 'Forbidden: Registrar authority is required.' }, { status: 403 });
    }
    const body = await req.json();
    const {
      category,
      studentFullName,
      gender,
      dateOfBirth,
      guardianFullName,
      guardianPhone,
      guardianEmail,
      residentialAddress,
      academicYear,
      targetGrade,
      targetSection,
      streamPreference,
      previousSchoolName,
      priorAcademicTranscripts,
      paymentOption,
      paymentMethod,
      paymentReference,
      registrarName,
    } = body;

    if (!studentFullName || !targetGrade || !targetSection || !guardianPhone || !guardianEmail) {
      return NextResponse.json(
        {
          success: false,
          error: 'Student full name, target grade, target section, guardian phone, and email are mandatory.',
        },
        { status: 400 }
      );
    }

    const result = workflowEngine.registrarDirectRegisterStudent({
      category: category || 'BRAND_NEW',
      studentFullName,
      gender: gender || 'MALE',
      dateOfBirth: dateOfBirth || '2010-01-01',
      guardianFullName: guardianFullName || `${studentFullName} Guardian`,
      guardianPhone,
      guardianEmail,
      residentialAddress,
      academicYear: academicYear || '2017 E.C. (2026/2027)',
      targetGrade,
      targetSection,
      streamPreference: streamPreference || 'Foundation Secondary',
      previousSchoolName,
      priorAcademicTranscripts,
      paymentOption: paymentOption || 'PAID',
      paymentMethod,
      paymentReference,
      registrarName: registrarName || 'Meseret Berhanu Kassa (ACT-04)',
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
      message: `Direct registration completed for ${result.studentMaster.fullName} (${result.studentMaster.studentId}). Account minted!`,
      data: {
        studentMaster: {
          id: result.studentMaster.id,
          studentId: result.studentMaster.studentId,
          fullName: result.studentMaster.fullName,
          gender: result.studentMaster.gender,
          dateOfBirth: result.studentMaster.dateOfBirth,
          guardianName: result.studentMaster.guardianName,
          guardianPhone: result.studentMaster.guardianPhone,
          guardianEmail: result.studentMaster.guardianEmail,
          currentGrade: result.studentMaster.currentGrade,
          currentSection: result.studentMaster.currentSection,
          currentAcademicYear: result.studentMaster.currentAcademicYear,
          lifecycleStatus: result.studentMaster.lifecycleStatus,
          pathway: result.studentMaster.pathway,
          priorAcademicTranscripts: result.studentMaster.priorAcademicTranscripts,
          enrolledSubjects: result.studentMaster.enrolledSubjects,
          enrollmentHistory: result.studentMaster.enrollmentHistory,
          paymentHistory: result.studentMaster.paymentHistory,
          account: {
            username: result.studentMaster.account.username,
            email: result.studentMaster.account.email,
            status: result.studentMaster.account.status,
            mustChangePassword: result.studentMaster.account.mustChangePassword,
          },
        },
        accountUsername: result.accountUsername,
        activationUrl: result.activationUrl,
        accountCreated: true,
        emailSent: emailResult.success,
        emailStatus: emailResult.status,
        emailError: emailResult.error,
        recipientEmail: result.studentMaster.guardianEmail,
        loginInstructions: 'Log in at /login using the credentials sent to the registered guardian email.',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to execute direct registration' },
      { status: 500 }
    );
  }
}
