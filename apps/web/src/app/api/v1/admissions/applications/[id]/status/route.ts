import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request, context: any) {
  try {
    const resolvedParams = await Promise.resolve(context?.params);
    const id = decodeURIComponent(resolvedParams?.id || '');
    if (!id) {
      return NextResponse.json({ success: false, error: 'application reference is required' }, { status: 400 });
    }
    const timeline = workflowEngine.getApplicationTimeline(id);
    return NextResponse.json({ success: true, data: timeline });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Application not found' },
      { status: err.message?.includes('not found') ? 404 : 500 }
    );
  }
}

export async function PATCH(req: Request, context: any) {
  try {
    const resolvedParams = await Promise.resolve(context?.params);
    const rawId = resolvedParams?.id || '';
    const id = decodeURIComponent(rawId);
    const body = await req.json();
    const { action, officerName, notes, correctionNotes, reason, updatedData } = body;

    if (!action) {
      return NextResponse.json(
        { success: false, error: 'action is required (APPROVE | REQUEST_CORRECTION | REJECT | RESUBMIT)' },
        { status: 400 }
      );
    }

    if (action === 'APPROVE') {
      const updated = workflowEngine.admissionApproveAndSendToFinance(
        id,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        notes
      );
      return NextResponse.json({
        success: true,
        message: `Application ${id} approved and dispatched to Finance queue.`,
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
        id,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        correctionNotes
      );
      return NextResponse.json({
        success: true,
        message: `Application ${id} returned to applicant for corrections.`,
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
        id,
        officerName || 'Biruk Worku Tesfaye (ACT-05)',
        reason
      );
      return NextResponse.json({
        success: true,
        message: `Application ${id} rejected.`,
        data: updated,
      });
    }

    if (action === 'RESUBMIT') {
      const updated = workflowEngine.updateApplicantCorrections(id, updatedData || {});
      return NextResponse.json({
        success: true,
        message: `Corrections for application ${id} resubmitted for Admission review.`,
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
