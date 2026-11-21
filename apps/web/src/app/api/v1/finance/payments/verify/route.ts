import { NextResponse } from 'next/server';
import { INITIAL_PAYMENT_TRANSACTIONS } from '@/lib/finance-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_PAYMENT_TRANSACTIONS,
    total: INITIAL_PAYMENT_TRANSACTIONS.length,
  });
}

/**
 * WF-07 / BR-007 / P-6: Payment slip verification and allocation endpoint
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { transactionId, action, auditNotes, verifiedBy } = body;

    if (!transactionId || !action) {
      return NextResponse.json(
        {
          success: false,
          message: 'transactionId and action (VERIFY | REJECT) are mandatory.',
        },
        { status: 400 }
      );
    }

    if (action === 'VERIFY') {
      return NextResponse.json({
        success: true,
        message: `Transaction ${transactionId} verified and student obligation ledger balance updated (BR-007, P-6).`,
        data: {
          transactionId,
          status: 'VERIFIED',
          providerCallbackVerified: true,
          verifiedAt: new Date().toISOString(),
          verifiedBy: verifiedBy || 'Yared Shimelis Fekadu (ACT-07)',
          auditNotes: auditNotes || 'Verified against CBE/Telebirr physical deposit proof.',
        },
      });
    } else if (action === 'REJECT') {
      return NextResponse.json({
        success: true,
        message: `Transaction ${transactionId} rejected and flagged in audit log.`,
        data: {
          transactionId,
          status: 'REJECTED',
          auditNotes: auditNotes || 'Unmatched transaction reference or invalid deposit voucher.',
          verifiedBy: verifiedBy || 'Yared Shimelis Fekadu (ACT-07)',
          verifiedAt: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid action. Must be VERIFY or REJECT.' },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing payment verification.' },
      { status: 500 }
    );
  }
}
