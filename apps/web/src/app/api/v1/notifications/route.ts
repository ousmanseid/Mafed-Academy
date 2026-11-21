import { NextResponse } from 'next/server';
import { workflowEngine } from '@/lib/server/workflow-engine';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const actor = searchParams.get('actor') || undefined;

    const notifs = workflowEngine.getNotifications(actor);
    return NextResponse.json({
      success: true,
      total: notifs.length,
      unreadCount: notifs.filter((n) => !n.read).length,
      data: notifs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to get notifications' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const { notificationId } = body;

    if (!notificationId) {
      return NextResponse.json(
        { success: false, error: 'notificationId is required' },
        { status: 400 }
      );
    }

    workflowEngine.markNotificationRead(notificationId);
    return NextResponse.json({
      success: true,
      message: 'Notification marked as read',
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to mark notification read' },
      { status: 500 }
    );
  }
}
