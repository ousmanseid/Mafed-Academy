import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';
import { emailService } from '@/lib/server/email-service';

export async function POST(req: Request) {
  try {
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
        ...result,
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
      { success: false, error: err.message || 'Failed to execute direct registration' },
      { status: 500 }
    );
  }
}
