import { NextResponse } from 'next/server';
import { INITIAL_ACCOUNT_LOCKOUTS } from '@/lib/superadmin-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_ACCOUNT_LOCKOUTS,
    total: INITIAL_ACCOUNT_LOCKOUTS.length,
  });
}

/**
 * SC-02: Account lockout resolution endpoint
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, lockoutId, releasedBy } = body;

    if (action === 'RELEASE' || (!action && lockoutId)) {
      if (!lockoutId) {
        return NextResponse.json(
          { success: false, message: 'lockoutId is required.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Account lockout ${lockoutId} released by Super Administrator.`,
        data: {
          lockoutId,
          status: 'RELEASED',
          releasedAt: new Date().toISOString(),
          releasedBy: releasedBy || 'Dr. Henok Tadesse Wolde (ACT-01)',
        },
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid action. Supported: RELEASE.' },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing lockout release.' },
      { status: 500 }
    );
  }
}
