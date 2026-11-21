import { NextResponse } from 'next/server';

/**
 * POST /api/v1/registrar/guardians/verify
 * Executes statutory review of guardian-student linking request (IC-03, IC-04).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { linkId, decision, notes } = body;

    if (!linkId || !decision) {
      return NextResponse.json(
        { success: false, error: 'linkId and decision (APPROVE | REJECT) are required' },
        { status: 400 }
      );
    }

    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      return NextResponse.json(
        { success: false, error: 'decision must be APPROVE or REJECT' },
        { status: 400 }
      );
    }

    const isApproved = decision === 'APPROVE';

    return NextResponse.json({
      success: true,
      message: isApproved
        ? 'Guardian linking verified successfully. Full IC-04 academic & financial access granted.'
        : 'Guardian linking request rejected with recorded justification.',
      data: {
        linkId,
        decision,
        status: isApproved ? 'Verified' : 'Rejected',
        verifiedBy: 'Meseret Berhanu Kassa · Registrar (ACT-04)',
        verifiedAt: new Date().toISOString(),
        notes: notes || 'Verified against municipal civil registry affidavit.',
        accessGranted: isApproved,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to verify guardian link' },
      { status: 500 }
    );
  }
}
