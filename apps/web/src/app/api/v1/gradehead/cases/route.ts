import { NextResponse } from 'next/server';
import { INITIAL_DISCIPLINARY_CASES } from '@/lib/gradehead-data';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: INITIAL_DISCIPLINARY_CASES,
    total: INITIAL_DISCIPLINARY_CASES.length,
  });
}

/**
 * MOD-09 / WF-08 / BR-016: Head of Grade pastoral & disciplinary case handler
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, caseId, studentName, studentId, section, incidentType, severity, hearingNotes, restorativeOutcome } = body;

    if (action === 'CREATE') {
      if (!studentName || !incidentType || !severity) {
        return NextResponse.json(
          { success: false, message: 'studentName, incidentType, and severity are required.' },
          { status: 400 }
        );
      }

      const randNum = Math.floor(100 + Math.random() * 900);
      const newCase = {
        id: `case-${Date.now()}`,
        caseNumber: `DISC-2026-${randNum}`,
        studentName,
        studentId: studentId || 'STD-2024-XXXX',
        section: section || '11-A',
        incidentType,
        severity,
        status: severity === 'LEVEL_3_SUSPENSION_REVIEW' ? 'ESCALATED_TO_DIRECTOR' : 'OPEN',
        reportedAt: 'Just now',
        reportedBy: 'Bethlehem Assefa (ACT-10)',
        details: incidentType,
        hearingNotes: hearingNotes || undefined,
        restorativeOutcome: restorativeOutcome || undefined,
      };

      return NextResponse.json({
        success: true,
        message: `Disciplinary incident ${newCase.caseNumber} registered successfully.`,
        data: newCase,
      });
    }

    if (action === 'RESOLVE' || action === 'UPDATE_STATUS') {
      if (!caseId) {
        return NextResponse.json(
          { success: false, message: 'caseId is required for update.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Disciplinary case ${caseId} updated successfully.`,
        data: {
          caseId,
          status: 'RESOLVED',
          hearingNotes: hearingNotes || 'Hearing concluded by Head of Grade.',
          restorativeOutcome: restorativeOutcome || 'Restorative conduct pledge signed.',
          resolvedAt: new Date().toISOString(),
        },
      });
    }

    if (action === 'ESCALATE_TO_DIRECTOR') {
      if (!caseId) {
        return NextResponse.json(
          { success: false, message: 'caseId is required for escalation.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        success: true,
        message: `Case ${caseId} escalated to School Director (ACT-03) for formal suspension review under BR-016.`,
        data: {
          caseId,
          status: 'ESCALATED_TO_DIRECTOR',
          severity: 'LEVEL_3_SUSPENSION_REVIEW',
          escalatedAt: new Date().toISOString(),
          escalatedBy: 'Bethlehem Assefa Tefera (Head of Grade 11)',
        },
      });
    }

    return NextResponse.json(
      { success: false, message: 'Invalid action. Supported: CREATE, RESOLVE, ESCALATE_TO_DIRECTOR.' },
      { status: 400 }
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Internal server error processing disciplinary case.' },
      { status: 500 }
    );
  }
}
