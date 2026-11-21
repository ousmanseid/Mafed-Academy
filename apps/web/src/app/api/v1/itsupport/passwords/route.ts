import { NextResponse } from 'next/server';
import { INITIAL_PASSWORD_RESETS, SupervisedPasswordResetRequest } from '@/lib/itsupport-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_PASSWORD_RESETS,
    total: INITIAL_PASSWORD_RESETS.length,
    pendingVerificationCount: INITIAL_PASSWORD_RESETS.filter((r) => r.status === 'PENDING_PHYSICAL_VERIFICATION').length,
  });
}

/**
 * SC-05: Supervised Credential & MFA Reset Verification Handler
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, requestId, verifierTechnician, reason } = body;

    if (!requestId) {
      return NextResponse.json({ success: false, message: 'requestId is required.' }, { status: 400 });
    }

    if (action === 'REJECT') {
      return NextResponse.json({
        success: true,
        message: `Password reset request ${requestId} rejected: ${reason || 'Physical ID not presented.'}`,
        data: {
          requestId,
          status: 'REJECTED',
          completedAt: new Date().toISOString(),
        },
      });
    }

    // Default action: APPROVE_WITH_PHYSICAL_VERIFICATION (SC-05)
    const randomOtp = `MF-${Math.floor(100000 + Math.random() * 900000)}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    return NextResponse.json({
      success: true,
      message: `Staff physical identity verified under SC-05. Single-use OTP dispatched (15m validity).`,
      data: {
        requestId,
        status: 'APPROVED_OTP_DISPATCHED',
        inPersonVerified: true,
        temporaryOtp: randomOtp,
        otpExpiresAt: expiresAt,
        verifierTechnician: verifierTechnician || 'Henok Alemayehu Tadesse (STF-IT-001)',
        completedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
