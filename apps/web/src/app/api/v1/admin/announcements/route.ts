import { NextResponse } from 'next/server';
import { INITIAL_ANNOUNCEMENTS } from '@/lib/admin-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_ANNOUNCEMENTS,
    total: INITIAL_ANNOUNCEMENTS.length,
  });
}

/**
 * MOD-13: Institutional broadcast notices publisher endpoint
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, title, content, audience, priority, pinned, publishedBy, announcementId, status } = body;

    if (action === 'PUBLISH' || !action) {
      if (!title) {
        return NextResponse.json(
          { success: false, message: 'Notice headline (title) is required.' },
          { status: 400 }
        );
      }

      const randNum = Math.floor(100 + Math.random() * 900);
      const newNotice = {
        id: `ANC-${Date.now()}`,
        announcementCode: `ANC-2026-${randNum}`,
        title,
        content: content || title,
        audience: audience || 'ALL',
        priority: priority || 'ROUTINE',
        publishedAt: 'Just now',
        publishedBy: publishedBy || 'Almaz Tadesse Bekele (ACT-02)',
        pinned: Boolean(pinned),
        status: 'PUBLISHED',
      };

      return NextResponse.json({
        success: true,
        message: `Announcement ${newNotice.announcementCode} broadcast successfully to ${newNotice.audience}.`,
        data: newNotice,
      });
    }

    if (action === 'UPDATE_STATUS') {
      if (!announcementId || !status) {
        return NextResponse.json(
          { success: false, message: 'announcementId and status are required.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Announcement ${announcementId} status updated to ${status}.`,
        data: {
          announcementId,
          status,
          updatedAt: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid action. Supported: PUBLISH, UPDATE_STATUS.' },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing announcement.' },
      { status: 500 }
    );
  }
}
