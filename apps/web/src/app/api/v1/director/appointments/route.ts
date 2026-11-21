import { NextResponse } from 'next/server';
import { INITIAL_LEADERSHIP_APPOINTMENTS } from '@/lib/director-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_LEADERSHIP_APPOINTMENTS,
    total: INITIAL_LEADERSHIP_APPOINTMENTS.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, appointmentRef, leaderName, roleTitle, departmentOrGrade, startDate, endDate, revocationReason } = body;

    // Action: Activate Draft (WF-13)
    if (action === 'ACTIVATE') {
      if (!appointmentRef) {
        return NextResponse.json(
          { success: false, message: 'Appointment reference is required for activation.' },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: `Leadership appointment ${appointmentRef} activated successfully.`,
        data: {
          appointmentRef,
          status: 'Active',
          activatedAt: new Date().toISOString().split('T')[0],
        },
      });
    }

    // Action: Revoke Appointment (WF-13, IC-11)
    if (action === 'REVOKE') {
      if (!appointmentRef || !revocationReason) {
        return NextResponse.json(
          { success: false, message: 'Appointment reference and audited revocation reason are required.' },
          { status: 400 }
        );
      }
      return NextResponse.json({
        success: true,
        message: `Leadership appointment ${appointmentRef} revoked with audited reason.`,
        data: {
          appointmentRef,
          status: 'Revoked',
          revocationReason,
          revokedAt: new Date().toISOString().split('T')[0],
        },
      });
    }

    // Action: Create Appointment (BR-021, IC-11 mandatory term dates)
    if (!leaderName || !roleTitle || !departmentOrGrade || !startDate || !endDate) {
      return NextResponse.json(
        {
          success: false,
          message:
            'leaderName, roleTitle, departmentOrGrade, startDate, and endDate are all required (IC-11).',
        },
        { status: 400 }
      );
    }

    const newRef = `APT-2026-0${Math.floor(Math.random() * 800) + 100}`;
    return NextResponse.json({
      success: true,
      message: `Leadership appointment drafted under reference ${newRef}.`,
      data: {
        appointmentRef: newRef,
        leaderName,
        roleTitle,
        departmentOrGrade,
        startDate,
        endDate,
        status: 'Draft',
        appointedBy: 'Dr. Girma Haile Mekonnen',
        appointedAt: new Date().toISOString().split('T')[0],
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
