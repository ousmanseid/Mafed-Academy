import { NextResponse } from 'next/server';
import { INITIAL_WORKSTATIONS, CampusWorkstation } from '@/lib/itsupport-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_WORKSTATIONS,
    total: INITIAL_WORKSTATIONS.length,
    onlineCount: INITIAL_WORKSTATIONS.filter((w) => w.status === 'ONLINE').length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, workstationId, status } = body;

    if (!workstationId) {
      return NextResponse.json({ success: false, message: 'workstationId is required.' }, { status: 400 });
    }

    if (action === 'PING') {
      const pingLatency = Number((Math.random() * 2 + 0.8).toFixed(1));
      return NextResponse.json({
        success: true,
        message: `Workstation ${workstationId} responded to ICMP echo in ${pingLatency} ms.`,
        data: {
          workstationId,
          lastPingMs: pingLatency,
          status: 'ONLINE',
          lastSeen: 'Just now',
        },
      });
    }

    if (action === 'SET_STATUS') {
      return NextResponse.json({
        success: true,
        message: `Workstation ${workstationId} status updated to ${status || 'ONLINE'}.`,
        data: {
          workstationId,
          status: status || 'ONLINE',
        },
      });
    }

    return NextResponse.json({ success: false, message: 'Invalid action provided.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
