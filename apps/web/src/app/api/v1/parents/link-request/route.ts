import { NextResponse } from 'next/server';

/**
 * POST /api/v1/parents/link-request
 * Queues a new ward guardianship link request for Registrar verification (IC-03, IC-04).
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { studentCode, birthDate, relationshipType, documentName } = body;

    if (!studentCode || !birthDate || !relationshipType) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required parameters: studentCode, birthDate, and relationshipType are mandatory.',
        },
        { status: 400 }
      );
    }

    const newRequestId = `link-req-${Date.now()}`;
    const submissionDate = new Date().toISOString();

    return NextResponse.json({
      success: true,
      message:
        'Ward link request submitted successfully. Queued for Registrar verification (Meseret Berhanu). Notification will be sent upon review.',
      data: {
        requestId: newRequestId,
        studentCode: studentCode.trim().toUpperCase(),
        relationshipType,
        documentAttached: !!documentName,
        status: 'Pending',
        submissionDate,
        slaHours: 48,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to submit ward link request' },
      { status: 500 }
    );
  }
}
