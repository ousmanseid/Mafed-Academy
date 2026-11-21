import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

interface RouteContext {
  params: Promise<{ caseId: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const { caseId } = await context.params;
    const body = await req.json();
    const { officerName, paymentMethod, paymentReference, amountPaidEtb } = body;

    if (!paymentMethod || !paymentReference) {
      return NextResponse.json(
        { success: false, error: 'paymentMethod and paymentReference are required.' },
        { status: 400 }
      );
    }

    const result = workflowEngine.financePayReturningStudent(caseId, {
      officerName: officerName || 'Yared Shimelis Fekadu (ACT-07)',
      paymentMethod,
      paymentReference,
      amountPaidEtb: Number(amountPaidEtb) || 4500,
    });

    return NextResponse.json({
      success: true,
      message: `1-Month tuition payment verified under receipt ${result.receiptNumber}. Case transferred to Registrar for confirmation.`,
      data: result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to verify returning student payment' },
      { status: 500 }
    );
  }
}
