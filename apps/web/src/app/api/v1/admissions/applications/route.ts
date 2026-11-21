import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;
    const pathway = searchParams.get('pathway') || undefined;
    const search = searchParams.get('search') || undefined;

    const applications = workflowEngine.getApplications({
      status,
      pathway,
      search,
    });

    return NextResponse.json({
      success: true,
      total: applications.length,
      data: applications,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to list applications' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();

    // Required fields validation
    if (!body.studentFullName || !body.guardianFullName || !body.guardianPhone || !body.targetGrade) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing mandatory fields: studentFullName, guardianFullName, guardianPhone, and targetGrade are required.',
        },
        { status: 400 }
      );
    }

    const application = workflowEngine.submitApplication({
      pathway: body.pathway === 'TRANSFER' ? 'TRANSFER' : 'NEW',
      studentFullName: body.studentFullName,
      gender: body.gender || 'MALE',
      dateOfBirth: body.dateOfBirth || '2010-01-01',
      birthCertificateNumber: body.birthCertificateNumber || 'BC-PENDING',
      residentialAddress: body.residentialAddress || 'Addis Ababa, Ethiopia',
      guardianFullName: body.guardianFullName,
      guardianRelationship: body.guardianRelationship || 'Parent',
      guardianPhone: body.guardianPhone,
      guardianEmail: body.guardianEmail || '',
      guardianNationalId: body.guardianNationalId,
      academicYear: body.academicYear || '2017 E.C. (2026/2027)',
      targetGrade: body.targetGrade,
      streamPreference: body.streamPreference || 'Foundation Secondary',
      previousSchoolName: body.previousSchoolName,
      previousSchoolRegion: body.previousSchoolRegion,
      lastGradeCompleted: body.lastGradeCompleted,
      previousGradeAverage: body.previousGradeAverage,
      transferReason: body.transferReason,
      documents: body.documents || [],
      paymentRequiredEtb: body.paymentRequiredEtb,
    });

    return NextResponse.json({
      success: true,
      message: `Application submitted successfully under reference ${application.applicationNumber}`,
      data: application,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to submit application' },
      { status: 500 }
    );
  }
}
