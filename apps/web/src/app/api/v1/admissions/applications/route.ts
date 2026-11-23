import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;
    const pathway = searchParams.get('pathway') || undefined;
    const search = searchParams.get('search') || undefined;
    const reference = searchParams.get('reference') || searchParams.get('applicationNumber') || undefined;
    const track = searchParams.get('track');
    if (track && reference) {
      const timeline = workflowEngine.getApplicationTimeline(reference);
      return NextResponse.json({ success: true, data: timeline });
    }

    const applications = workflowEngine.getApplications({
      status,
      pathway,
      search: search || reference,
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

    const studentFullName = body.studentFullName || body.personalInfo?.fullName;
    const guardianFullName = body.guardianFullName || body.guardianInfo?.fullName;
    const guardianPhone = body.guardianPhone || body.guardianInfo?.primaryPhone || body.guardianInfo?.phone;
    const targetGrade = body.targetGrade || body.academicSelection?.targetGrade;
    const guardianEmail = body.guardianEmail || body.guardianInfo?.email || body.applicantEmail || '';
    const dateOfBirth = body.dateOfBirth || body.personalInfo?.dateOfBirth || '2010-01-01';
    const gender = body.gender || body.personalInfo?.gender || 'MALE';
    const pathway = body.pathway === 'TRANSFER' ? 'TRANSFER' : 'NEW';
    const academicYear = body.academicYear || body.academicSelection?.academicYear || '2017 E.C. (2026/2027)';
    const streamPreference = body.streamPreference || body.academicSelection?.stream || 'Foundation Secondary';
    const previousSchoolName = body.previousSchoolName || body.academicSelection?.previousSchoolName;
    const lastGradeCompleted = body.lastGradeCompleted || body.academicSelection?.lastCompletedGrade;
    const subjectMarks = body.subjectMarks || body.academicSelection?.subjectMarks || body.personalInfo?.subjectMarks;

    // Required fields validation
    if (!studentFullName || !guardianFullName || !guardianPhone || !targetGrade) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing mandatory fields: studentFullName, guardianFullName, guardianPhone, and targetGrade are required.',
        },
        { status: 400 }
      );
    }

    const application = workflowEngine.submitApplication({
      pathway,
      studentFullName,
      gender,
      dateOfBirth,
      birthCertificateNumber: body.birthCertificateNumber || body.personalInfo?.birthCertificateNumber || 'BC-PENDING',
      residentialAddress: body.residentialAddress || body.guardianInfo?.residentialAddress || 'Addis Ababa, Ethiopia',
      guardianFullName,
      guardianRelationship: body.guardianRelationship || body.guardianInfo?.relationship || 'Parent',
      guardianPhone,
      guardianEmail,
      guardianNationalId: body.guardianNationalId || body.guardianInfo?.nationalIdNumber,
      academicYear,
      targetGrade,
      streamPreference,
      previousSchoolName,
      previousSchoolRegion: body.previousSchoolRegion || body.academicSelection?.previousSchoolRegion,
      lastGradeCompleted,
      previousGradeAverage: body.previousGradeAverage || body.academicSelection?.previousGradeAverage,
      transferReason: body.transferReason || body.academicSelection?.transferReason,
      subjectMarks: Array.isArray(subjectMarks)
        ? subjectMarks.map((mark: any) => ({
            subjectName: String(mark.subjectName || mark.name || ''),
            marks: Number(mark.marks ?? mark.score ?? 0),
            maxMarks: mark.maxMarks ? Number(mark.maxMarks) : undefined,
            rank: mark.rank === undefined || mark.rank === null ? undefined : Number(mark.rank),
            semester: mark.semester === 'Semester 2' ? 'Semester 2' as const : 'Semester 1' as const,
          })).filter((mark: any) => mark.subjectName)
        : undefined,
      documents: body.documents || [],
      paymentMethod: body.paymentMethod,
      paymentReference: body.paymentReference,
      paymentRequiredEtb: body.paymentRequiredEtb,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Application submitted successfully under reference ${application.applicationNumber}`,
        data: application,
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to submit application' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
    if (actor && actor !== 'ACT_05' && actor !== 'ACT_01' && actor !== 'ACT_02') {
      return NextResponse.json({ success: false, error: 'Forbidden: Admission authority is required.' }, { status: 403 });
    }
    const body = await req.json();
    const { applicationNumber, id, action, officerName, notes, correctionNotes, reason, updatedData } = body;
    const targetId = applicationNumber || id;

    if (!targetId || !action) {
      return NextResponse.json(
        { success: false, error: 'applicationNumber and action (APPROVE | REQUEST_CORRECTION | REJECT | WAITLIST | RESUBMIT) are required.' },
        { status: 400 }
      );
    }

    if (action === 'WAITLIST') {
      const updated = workflowEngine.admissionPlaceOnWaitlist(
        targetId,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        notes
      );
      return NextResponse.json({
        success: true,
        message: `Application ${targetId} placed on Waiting List.`,
        data: updated,
      });
    }

    if (action === 'VERIFY_MARKS') {
      const updated = workflowEngine.admissionVerifyApplicationMarks(
        targetId,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        body.verified !== false,
        notes
      );
      return NextResponse.json({
        success: true,
        message: `Manually entered marks reviewed for application ${targetId}.`,
        data: updated,
      });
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

