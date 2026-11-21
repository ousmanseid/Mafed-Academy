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

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { applicationNumber, id, action, officerName, notes, correctionNotes, reason, updatedData } = body;
    const targetId = applicationNumber || id;

    if (!targetId || !action) {
      return NextResponse.json(
        { success: false, error: 'applicationNumber and action (APPROVE | REQUEST_CORRECTION | REJECT | RESUBMIT) are required.' },
        { status: 400 }
      );
    }

    if (action === 'APPROVE') {
      const updated = workflowEngine.admissionApproveAndSendToFinance(
        targetId,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        notes
      );
      return NextResponse.json({
        success: true,
        message: `Application ${targetId} approved and dispatched to Finance queue.`,
        data: updated,
      });
    }

    if (action === 'REQUEST_CORRECTION') {
      if (!correctionNotes) {
        return NextResponse.json(
          { success: false, error: 'correctionNotes are mandatory when requesting correction.' },
          { status: 400 }
        );
      }
      const updated = workflowEngine.admissionRequestCorrection(
        targetId,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        correctionNotes
      );
      return NextResponse.json({
        success: true,
        message: `Application ${targetId} returned to applicant for corrections.`,
        data: updated,
      });
    }

    if (action === 'REJECT') {
      if (!reason) {
        return NextResponse.json(
          { success: false, error: 'Mandatory Rule UAT-01: An official rejection reason must be recorded.' },
          { status: 400 }
        );
      }
      const updated = workflowEngine.admissionRejectApplication(
        targetId,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        reason
      );
      return NextResponse.json({
        success: true,
        message: `Application ${targetId} rejected.`,
        data: updated,
      });
    }

    if (action === 'RESUBMIT') {
      const updated = workflowEngine.updateApplicantCorrections(targetId, updatedData || {});
      return NextResponse.json({
        success: true,
        message: `Corrections for application ${targetId} resubmitted for Admission review.`,
        data: updated,
      });
    }

    return NextResponse.json(
      { success: false, error: `Invalid action: ${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Error processing admission decision' },
      { status: 500 }
    );
  }
}

