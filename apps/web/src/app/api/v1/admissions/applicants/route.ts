import { NextResponse } from 'next/server';
import { INITIAL_APPLICANT_DOSSIERS } from '@/lib/admissions-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_APPLICANT_DOSSIERS,
    total: INITIAL_APPLICANT_DOSSIERS.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { fullName, gradeTarget, streamTarget, pathway, parentName, parentPhone, parentEmail } = body;

    if (!fullName || !gradeTarget || !parentName || !parentPhone) {
      return NextResponse.json(
        { success: false, message: 'fullName, gradeTarget, parentName, and parentPhone are required.' },
        { status: 400 }
      );
    }

    const appNum = `ADM-2026-000${Math.floor(Math.random() * 800) + 110}`;

    return NextResponse.json({
      success: true,
      message: `Applicant registered under dossier ${appNum}.`,
      data: {
        applicationNumber: appNum,
        fullName,
        gradeTarget,
        streamTarget: streamTarget || 'Foundation Secondary',
        pathway: pathway || 'New',
        parentName,
        parentPhone,
        parentEmail: parentEmail || '',
        submittedAt: new Date().toISOString(),
        status: 'Submitted',
        documentsVerified: false,
        appFeeVerified: true,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
