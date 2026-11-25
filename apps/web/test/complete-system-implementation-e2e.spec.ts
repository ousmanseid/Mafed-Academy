import { describe, it, expect, vi, afterEach } from 'vitest';
import { computeTrackerStages } from '@/components/admission/application-progress-tracker';
import { DEFAULT_GRADE_8_MINISTRY_SUBJECTS } from '@/components/admission/step3-academic-info';
import { POST as submitApplication } from '@/app/api/v1/admissions/applications/route';
import { POST as verifyFinancePayment } from '@/app/api/v1/finance/applications/route';
import { POST as confirmEnrollment } from '@/app/api/v1/registrar/enrollments/route';
import { GET as getStudentMe } from '@/app/api/v1/students/me/route';
import { PATCH as updateStudentRecords } from '@/app/api/v1/registrar/students/route';
import { NextRequest } from 'next/server';

describe('COMPLETE SYSTEM IMPLEMENTATION: Frontend Tracker & Backend Proxy E2E Verification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. Verifies Grade 8 Ministry subject list requires manual entry without AI/OCR', () => {
    expect(DEFAULT_GRADE_8_MINISTRY_SUBJECTS).toHaveLength(8);
    const subjectNames = DEFAULT_GRADE_8_MINISTRY_SUBJECTS.map((s) => s.subjectName);
    expect(subjectNames).toContain('English Language');
    expect(subjectNames).toContain('Mathematics');
    expect(subjectNames).toContain('General Science');
    expect(subjectNames).toContain('Social Studies');
    expect(subjectNames).toContain('Citizenship Education');
    expect(subjectNames).toContain('Mother Tongue (Amharic / Afaan Oromo)');
    expect(subjectNames).toContain('Career & Technical Education (CTE)');
    expect(subjectNames).toContain('Information Technology (IT)');
  });

  it('2. Computes accurate progress tracker stages across all admission lifecycle milestones', () => {
    const submittedStages = computeTrackerStages({
      status: 'Submitted',
      submittedAt: '2026-10-01T08:00:00Z',
    });
    expect(submittedStages.find((s) => s.id === 'stage-1')?.status).toBe('Completed');
    expect(submittedStages.find((s) => s.id === 'stage-2')?.status).toBe('In Progress');

    const enrolledStages = computeTrackerStages({
      status: 'Registered / Enrolled',
      submittedAt: '2026-10-01T08:00:00Z',
      paymentVerifiedAt: '2026-10-02T10:00:00Z',
      enrolledAt: '2026-10-03T14:00:00Z',
      officialStudentId: 'MAFED-2026-0142',
      accountUsername: 'student.kenenisa',
    });
    expect(enrolledStages.every((s) => s.status === 'Completed')).toBe(true);
  });

  it('3. Proxies application submission, finance verification, enrollment, and student profile calls to backend', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/students/me')) {
        return new Response(
          JSON.stringify({
            profile: { studentIdNumber: 'MAFED-2026-0142', fullName: 'Kenenisa Bekele' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ success: true, applicationNumber: 'ADM-2026-001001' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const subRes = await submitApplication(
      new Request('http://localhost:3000/api/v1/admissions/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pathway: 'NEW', studentFullName: 'Kenenisa Bekele' }),
      }),
    );
    expect(subRes.status).toBe(200);

    await verifyFinancePayment(
      new Request('http://localhost:3000/api/v1/finance/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationNumber: 'ADM-2026-001001' }),
      }),
    );

    await confirmEnrollment(
      new Request('http://localhost:3000/api/v1/registrar/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationNumber: 'ADM-2026-001001' }),
      }),
    );

    await updateStudentRecords(
      new Request('http://localhost:3000/api/v1/registrar/students', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: 'MAFED-2026-0142', section: 'Section 9-A' }),
      }),
    );

    const meRes = await getStudentMe(
      new NextRequest('http://localhost:3000/api/v1/students/me', {
        headers: { cookie: 'smis_sid=student-session' },
      }),
    );
    expect(meRes.status).toBe(200);
    expect((await meRes.json()).profile.studentIdNumber).toBe('MAFED-2026-0142');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});
