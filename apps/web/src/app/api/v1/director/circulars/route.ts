import { NextResponse } from 'next/server';
import { INITIAL_DIRECTOR_CIRCULARS } from '@/lib/director-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_DIRECTOR_CIRCULARS,
    total: INITIAL_DIRECTOR_CIRCULARS.length,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { title, summary, content, targetAudience, isUrgent, signedBy } = body;

    if (!title || !content) {
      return NextResponse.json(
        { success: false, message: 'Title and content are required to promulgate a circular.' },
        { status: 400 }
      );
    }

    const randNum = Math.floor(Math.random() * 900) + 100;
    const circRef = `DIR-CIR-2026-${String(randNum).padStart(3, '0')}`;

    return NextResponse.json({
      success: true,
      message: `Circular ${circRef} successfully promulgated school-wide.`,
      data: {
        circularNumber: circRef,
        title,
        summary: summary || title,
        content,
        targetAudience: targetAudience || 'All School Community',
        publishedDate: new Date().toISOString().split('T')[0],
        isUrgent: Boolean(isUrgent),
        signedBy: signedBy || 'Dr. Girma Haile Mekonnen',
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
