import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const actor = searchParams.get('actor') || undefined;

    // We can read audit logs directly from engine
    const state = (workflowEngine as any).state;
    let logs = state?.auditLogs || [];

    if (actor && actor !== 'ALL') {
      logs = logs.filter((l: any) => l.actorCode === actor);
    }

    return NextResponse.json({
      success: true,
      total: logs.length,
      data: logs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to retrieve audit trail' },
      { status: 500 }
    );
  }
}
