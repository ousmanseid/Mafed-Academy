import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request) {
  try {
    const actor = req.headers.get('x-user-actor') || req.headers.get('x-actor-code');
    if (actor && actor !== 'ACT_01' && actor !== 'ACT-01') {
      return NextResponse.json({ success: false, error: 'Forbidden: Super Administrator authority is required.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const actorCode = searchParams.get('actorCode') || undefined;
    const action = searchParams.get('action') || undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : 100;

    const logs = workflowEngine.getAuditLogs({ actorCode, action, limit });

    return NextResponse.json({
      success: true,
      data: logs,
      total: logs.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to retrieve forensic audit logs' },
      { status: 500 }
    );
  }
}
