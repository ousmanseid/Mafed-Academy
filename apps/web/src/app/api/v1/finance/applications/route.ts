import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET() {
  try {
    const applications = workflowEngine.getApplications({
      status: 'Approved by Admission — Awaiting Finance',
    });

    return NextResponse.json({
      success: true,
      total: applications.length,
      data: applications,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to list finance applications' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const actor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
    if (actor && actor !== 'ACT_07' && actor !== 'ACT_01' && actor !== 'ACT_02') {
      return NextResponse.json({ success: false, error: 'Forbidden: Finance authority is required.' }, { status: 403 });
    }
    const body = await req.json();
    const {
      applicationNumber,
      action,
      officerName,
      paymentMethod,
      paymentReference,
      amountPaidEtb,
      financeNotes,
      rejectionReason,
    } = body;

    if (!applicationNumber || !action) {
      return NextResponse.json(
        { success: false, error: 'applicationNumber and action (VERIFY | REJECT) are mandatory.' },
        { status: 400 }
      );
    }

    if (action === 'VERIFY') {
      if (!paymentMethod || !paymentReference) {
        return NextResponse.json(
          { success: false, error: 'paymentMethod and paymentReference are required for verification.' },
          { status: 400 }
        );
      }

      const updated = workflowEngine.financeVerifyPaymentAndSendToRegistrar(applicationNumber, {
        officerName: officerName || 'Yared Shimelis Fekadu (ACT-07)',
        paymentMethod,
        paymentReference,
        amountPaidEtb: Number(amountPaidEtb) || 5750,
        financeNotes,
      });

      return NextResponse.json({
        success: true,
        message: `Payment verified under receipt ${updated.receiptNumber}. Application sent to Registrar.`,
        data: updated,
      });
    }

    if (action === 'REJECT') {
      if (!rejectionReason) {
        return NextResponse.json(
          { success: false, error: 'rejectionReason is required when rejecting payment.' },
          { status: 400 }
        );
      }

      const updated = workflowEngine.financeRejectPayment(
        applicationNumber,
        officerName || 'Yared Shimelis Fekadu (ACT-07)',
        rejectionReason
      );

      return NextResponse.json({
        success: true,
        message: `Payment rejected for application ${applicationNumber}. Returned to Admission officer.`,
        data: updated,
      });
    }

    return NextResponse.json(
      { success: false, error: `Invalid action: ${action}. Must be VERIFY or REJECT.` },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to process finance payment step' },
      { status: 500 }
    );
  }
}
