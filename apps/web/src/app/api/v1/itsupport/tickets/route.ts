import { NextResponse } from 'next/server';
import { INITIAL_SUPPORT_TICKETS, HelpdeskTicket } from '@/lib/itsupport-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_SUPPORT_TICKETS,
    total: INITIAL_SUPPORT_TICKETS.length,
    openCount: INITIAL_SUPPORT_TICKETS.filter((t) => t.status !== 'RESOLVED').length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, ticketId, subject, requesterName, requesterRole, location, category, priority, description, resolutionNotes } = body;

    if (action === 'RESOLVE') {
      if (!ticketId) {
        return NextResponse.json({ success: false, message: 'ticketId is required to resolve ticket.' }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        message: `Ticket ${ticketId} resolved successfully. Closure notice dispatched.`,
        data: {
          ticketId,
          status: 'RESOLVED',
          resolvedAt: new Date().toISOString(),
          resolutionNotes: resolutionNotes || 'Technician resolved issue on-site.',
        },
      });
    }

    if (!subject || !requesterName || !location) {
      return NextResponse.json(
        { success: false, message: 'subject, requesterName, and location are required.' },
        { status: 400 }
      );
    }

    const newTicket: HelpdeskTicket = {
      id: `TCK-2026-0${Math.floor(87 + Math.random() * 900)}`,
      subject,
      requesterName,
      requesterRole: requesterRole || 'Staff',
      requesterEmail: body.requesterEmail || 'requester@mafed.edu.et',
      description: description || 'Logged via IT Support API.',
      category: category || 'HARDWARE',
      priority: priority || 'MEDIUM',
      status: 'OPEN',
      location,
      assignedTechnician: 'Henok Alemayehu Tadesse',
      createdAt: 'Just now',
    };

    return NextResponse.json({
      success: true,
      message: `Helpdesk incident ticket ${newTicket.id} created and dispatched to active queue.`,
      data: newTicket,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}
