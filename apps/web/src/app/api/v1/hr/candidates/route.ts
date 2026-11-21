import { NextResponse } from 'next/server';
import { INITIAL_CANDIDATES } from '@/lib/hr-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_CANDIDATES,
    total: INITIAL_CANDIDATES.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { candidateId, action } = body;

    if (!candidateId || !action) {
      return NextResponse.json(
        { success: false, message: 'candidateId and action are required.' },
        { status: 400 }
      );
    }

    if (action === 'SUBMIT_TO_DIRECTOR') {
      return NextResponse.json({
        success: true,
        message: `Candidate ${candidateId} submitted to School Director for hiring approval (BR-021).`,
        data: {
          candidateId,
          status: 'SelectedForDirector',
          directorApprovalStatus: 'PENDING',
          submittedDate: new Date().toISOString().split('T')[0],
        },
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid action specified.' },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
