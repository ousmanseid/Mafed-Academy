import { NextResponse } from 'next/server';
import { INITIAL_REFUND_ADJUSTMENTS } from '@/lib/finance-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_REFUND_ADJUSTMENTS,
    total: INITIAL_REFUND_ADJUSTMENTS.length,
  });
}

/**
 * UC-33 / D-55 / BR-025: Request refund or credit adjustment with dual authorization
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { invoiceNumber, studentCode, studentName, amountEtb, type, reason } = body;

    if (!invoiceNumber || !studentCode || !studentName || !amountEtb || !reason) {
      return NextResponse.json(
        {
          success: false,
          message: 'invoiceNumber, studentCode, studentName, amountEtb, and reason are mandatory.',
        },
        { status: 400 }
      );
    }

    const numAmount = Number(amountEtb);
    const requiresDirectorCoApproval = numAmount > 500 || type === 'REFUND';
    const randNum = Math.floor(Math.random() * 90) + 10;
    const adjustmentRef = `ADJ-2026-${String(randNum).padStart(4, '0')}`;

    return NextResponse.json({
      success: true,
      message: requiresDirectorCoApproval
        ? `Adjustment ${adjustmentRef} requires School Director co-approval (D-55, BR-025).`
        : `Adjustment ${adjustmentRef} approved within Accountant delegation threshold.`,
      data: {
        id: `adj-${Date.now()}`,
        adjustmentRef,
        invoiceNumber,
        studentCode,
        studentName,
        amountEtb: numAmount,
        type: type || 'CREDIT_ADJUSTMENT',
        reason,
        status: requiresDirectorCoApproval ? 'PENDING_DIRECTOR_COAPPROVAL' : 'APPROVED',
        requestedAt: new Date().toISOString().split('T')[0] ?? '',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing refund adjustment.' },
      { status: 500 }
    );
  }
}
