import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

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

    return NextResponse.json({
      success: true,
      message: `Direct registration completed for ${dataName(result.studentMaster.fullName)} (${result.studentMaster.studentId}). Account minted!`,
      data: result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to execute direct registration' },
      { status: 500 }
    );
  }
}

function dataName(name: string) {
  return name;
}
