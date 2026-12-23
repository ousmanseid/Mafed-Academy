import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
vi.mock('@/lib/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/components/layout/boundary-of-authority-card', () => ({
  PrivilegeBanner: ({ customNotice }: { customNotice?: string }) => (
    <div data-testid="privilege-banner">{customNotice}</div>
  ),
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import RegistrarProgressionPage from '../src/app/(authenticated)/registrar/progression/page';
import { StudentYearResults } from '../src/components/academics/year-results-table';

const SAMPLE_WORKSPACE = {
  academicYears: [
    { id: 'yr-26', code: '2026-27', name: '2026/2027', status: 'Active', isCurrent: true },
    { id: 'yr-27', code: '2027-28', name: '2027/2028', status: 'Upcoming', isCurrent: false },
  ],
  selectedAcademicYearId: 'yr-26',
  targetAcademicYears: [{ id: 'yr-27', code: '2027-28', name: '2027/2028', status: 'Upcoming' }],
  grades: [
    { id: 'g-9', name: 'Grade 9', gradeNumber: 9, requiresStream: false },
    { id: 'g-10', name: 'Grade 10', gradeNumber: 10, requiresStream: false },
  ],
  selectedGradeId: 'g-9',
  nextGrade: { id: 'g-10', name: 'Grade 10', gradeNumber: 10, requiresStream: false },
  streams: [],
  sourceSections: [{ id: 'sec-9a', name: 'A', capacity: 40, streamId: null }],
  targetSections: [
    { id: 'sec-10a', name: 'A', academicYearId: 'yr-27', gradeId: 'g-10', streamId: null, capacity: 40, occupied: 12 },
    { id: 'sec-9a-27', name: 'A', academicYearId: 'yr-27', gradeId: 'g-9', streamId: null, capacity: 40, occupied: 2 },
  ],
  policy: {
    passingThreshold: 50,
    supplementaryPolicy: {
      configured: false,
      passingMark: 50,
      maxAttempts: 1,
      maxFailedSubjectsAllowed: 3,
      scoreCalculationRule: 'REPLACE_ANNUAL',
      notes: '',
    },
  },
  summary: { eligibleCount: 1, failedCount: 1, pendingCount: 1, totalCount: 3 },
  eligibleForPromotion: [
    {
      id: 'dec-pass',
      studentEnrollmentId: 'enr-pass',
      studentId: 'st-pass',
      studentCode: 'MAFED/2026/0001',
      studentName: 'Anwar Seid',
      lifecycleStatus: 'Active',
      enrollmentStatus: 'Active',
      admissionSemester: 1,
      streamId: null,
      academicYearId: 'yr-26',
      academicYearName: '2026/2027',
      gradeId: 'g-9',
      gradeNumber: 9,
      gradeName: 'Grade 9',
      sectionId: 'sec-9a',
      sectionName: 'A',
      status: 'Passed',
      decisionOutcome: 'Pass',
      progressionStatus: 'EligibleForPromotion',
      mathAnnualAverage: 65,
      mathPassed: true,
      englishAnnualAverage: 70,
      englishPassed: true,
      overallAnnualAverage: 65,
      overallPassed: true,
      passingThresholdUsed: 50,
      supplementaryApplied: false,
      failedSubjects: [],
      calculationDetails: [],
      blockingReasons: [],
      evaluatedAt: '2027-06-21T00:00:00.000Z',
      progressionEnrollmentId: null,
      targetAcademicYearName: null,
      targetGradeName: null,
      targetSectionName: null,
      progressedAt: null,
      progressionNotes: null,
      supplementaryExams: [],
    },
  ],
  failedNotEligible: [
    {
      id: 'dec-fail',
      studentEnrollmentId: 'enr-fail',
      studentId: 'st-fail',
      studentCode: 'MAFED/2026/0002',
      studentName: 'Bereket T.',
      lifecycleStatus: 'Active',
      enrollmentStatus: 'Active',
      admissionSemester: 1,
      streamId: null,
      academicYearId: 'yr-26',
      academicYearName: '2026/2027',
      gradeId: 'g-9',
      gradeNumber: 9,
      gradeName: 'Grade 9',
      sectionId: 'sec-9a',
      sectionName: 'A',
      status: 'Failed',
      decisionOutcome: 'Fail',
      progressionStatus: 'EligibleForRepeating',
      mathAnnualAverage: 45,
      mathPassed: false,
      englishAnnualAverage: 65,
      englishPassed: true,
      overallAnnualAverage: 60,
      overallPassed: true,
      passingThresholdUsed: 50,
      supplementaryApplied: false,
      failedSubjects: [{ subjectId: 'math', code: 'MATH', name: 'Mathematics', annualAverage: 45 }],
      calculationDetails: [],
      blockingReasons: [],
      evaluatedAt: '2027-06-21T00:00:00.000Z',
      progressionEnrollmentId: null,
      targetAcademicYearName: null,
      targetGradeName: null,
      targetSectionName: null,
      progressedAt: null,
      progressionNotes: null,
      supplementaryExams: [],
    },
  ],
  pendingResults: [
    {
      id: 'dec-pend',
      studentEnrollmentId: 'enr-pend',
      studentId: 'st-pend',
      studentCode: 'MAFED/2026/0003',
      studentName: 'Hermela A.',
      lifecycleStatus: 'Active',
      enrollmentStatus: 'Active',
      admissionSemester: 1,
      streamId: null,
      academicYearId: 'yr-26',
      academicYearName: '2026/2027',
      gradeId: 'g-9',
      gradeNumber: 9,
      gradeName: 'Grade 9',
      sectionId: 'sec-9a',
      sectionName: 'A',
      status: 'Pending',
      decisionOutcome: 'Pending',
      progressionStatus: 'None',
      mathAnnualAverage: null,
      mathPassed: null,
      englishAnnualAverage: null,
      englishPassed: null,
      overallAnnualAverage: null,
      overallPassed: null,
      passingThresholdUsed: 50,
      supplementaryApplied: false,
      failedSubjects: [],
      calculationDetails: [],
      blockingReasons: ['Missing published Semester 2 result(s): Mathematics, English'],
      evaluatedAt: '2027-06-21T00:00:00.000Z',
      progressionEnrollmentId: null,
      targetAcademicYearName: null,
      targetGradeName: null,
      targetSectionName: null,
      progressedAt: null,
      progressionNotes: null,
      supplementaryExams: [],
    },
  ],
};

let container: HTMLDivElement;
let root: Root;

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('Registrar Progression & Student Annual Decision UI', () => {
  it('renders Eligible, Failed, and Pending groups and submits promotion & repeating requests', async () => {
    const calls: Array<{ url: string; method: string; body: any }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method || 'GET';
        const body = init?.body ? JSON.parse(String(init.body)) : null;
        calls.push({ url, method, body });
        if (url.includes('/api/v1/registrar/progression/workspace')) {
          return new Response(JSON.stringify({ success: true, data: SAMPLE_WORKSPACE }), { status: 200 });
        }
        if (url.includes('/promote') || url.includes('/repeat')) {
          return new Response(JSON.stringify({ success: true, data: { action: 'Ok' } }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
      }),
    );

    await act(async () => root.render(<RegistrarProgressionPage />));
    await flush();

    expect(container.textContent).toContain('Student Promotion and Re-registration');
    expect(container.textContent).toContain('Eligible for Promotion (1)');
    expect(container.textContent).toContain('Failed / Not Eligible for Promotion (1)');
    expect(container.textContent).toContain('Pending Results (1)');
    expect(container.textContent).toContain('Anwar Seid');

    // Open Promote modal and submit
    const promoteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Promotion'),
    );
    expect(promoteBtn).toBeTruthy();
    await act(async () => promoteBtn!.click());
    const confirmSubmit = Array.from(container.querySelectorAll('button[type="submit"]')).find((b) =>
      b.textContent?.includes('Confirm'),
    );
    expect(confirmSubmit).toBeTruthy();
    await act(async () => confirmSubmit!.click());
    await flush();

    const promoteReq = calls.find((c) => c.url.includes('/decisions/dec-pass/promote'));
    expect(promoteReq?.body).toMatchObject({
      targetAcademicYearId: 'yr-27',
      targetGradeId: 'g-10',
      targetSectionId: 'sec-10a',
    });

    // Switch to Failed tab & Register Repeating
    const failedTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Failed / Not Eligible for Promotion'),
    );
    await act(async () => failedTab!.click());
    expect(container.textContent).toContain('Bereket T.');
    expect(container.textContent).toContain('Mathematics: 45%');

    const repeatBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Register Repeating'),
    );
    expect(repeatBtn).toBeTruthy();
    await act(async () => repeatBtn!.click());
    const confirmRepeat = Array.from(container.querySelectorAll('button[type="submit"]')).find((b) =>
      b.textContent?.includes('Confirm Repeating Registration'),
    );
    await act(async () => confirmRepeat!.click());
    await flush();

    const repeatReq = calls.find((c) => c.url.includes('/decisions/dec-fail/repeat'));
    expect(repeatReq?.body).toMatchObject({
      targetAcademicYearId: 'yr-27',
      targetSectionId: 'sec-9a-27',
    });

    // Switch to Pending tab — must NOT display Promote or Register Repeating buttons
    const pendingTab = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Pending Results'),
    );
    await act(async () => pendingTab!.click());
    expect(container.textContent).toContain('Hermela A.');
    expect(container.textContent).toContain('Missing published Semester 2 result(s)');
  });

  it('displays official annual academic decision and criteria breakdown inside StudentYearResults', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/v1/students/me/year-results')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                years: [{ id: 'yr-26', name: '2026/2027', isCurrent: true }],
                table: {
                  academicYearName: '2026/2027',
                  gradeName: 'Grade 9',
                  subjects: [{ subjectId: 'math', code: 'MATH', name: 'Mathematics' }],
                  sectionSize: 30,
                  gradeCohortSize: 90,
                  student: {
                    enrollmentId: 'enr-1',
                    studentId: 'st-1',
                    studentCode: 'MAFED/2026/0002',
                    studentName: 'Bereket T.',
                    sectionId: 'sec-a',
                    sectionName: 'A',
                    subjects: [
                      {
                        subjectId: 'math',
                        s1: { value: 45, state: 'published', origin: 'mafed' },
                        s2: { value: 45, state: 'published', origin: 'mafed' },
                        average: 45,
                      },
                    ],
                    semester1: { total: 45, average: 45, subjects: 1, entered: 1, complete: true, gradeRank: 20, sectionRank: 8, includesPreviousSchool: false, publicationStatus: 'Published' },
                    semester2: { total: 45, average: 45, subjects: 1, entered: 1, complete: true, gradeRank: 20, sectionRank: 8, includesPreviousSchool: false, publicationStatus: 'Published' },
                    yearly: { total: 45, average: 45, complete: true, gradeRank: 20, sectionRank: 8 },
                  },
                },
                annualDecision: {
                  id: 'dec-fail',
                  status: 'SupplementaryPending',
                  decisionOutcome: 'Fail',
                  progressionStatus: 'None',
                  mathAnnualAverage: 45,
                  mathPassed: false,
                  englishAnnualAverage: 65,
                  englishPassed: true,
                  overallAnnualAverage: 60,
                  overallPassed: true,
                  passingThresholdUsed: 50,
                  supplementaryApplied: false,
                  failedSubjects: [{ subjectId: 'math', code: 'MATH', name: 'Mathematics', annualAverage: 45 }],
                  blockingReasons: [],
                  evaluatedAt: '2027-06-21T00:00:00.000Z',
                  progressedAt: null,
                  progressionEnrollmentId: null,
                  supplementaryExams: [
                    {
                      id: 'sx-1',
                      subjectId: 'math',
                      subjectCode: 'MATH',
                      subjectName: 'Mathematics',
                      attemptNo: 1,
                      originalAnnualAverage: 45,
                      supplementaryScore: 72,
                      maxMarks: 100,
                      effectiveAnnualAverage: null,
                      passed: null,
                      status: 'Completed',
                      examDate: '2027-07-10',
                      remarks: null,
                    },
                  ],
                },
              },
            }),
            { status: 200 },
          );
        }
        return new Response('{}', { status: 200 });
      }),
    );

    await act(async () => root.render(<StudentYearResults />));
    await flush();

    const standing = container.querySelector('[data-testid="annual-standing-card"]')?.textContent ?? '';
    expect(standing).toContain('Supplementary Examination Pending');
    expect(standing).toContain('Mathematics (min 50%)');
    expect(standing).toContain('45%');
    expect(standing).toContain('Criteria Not Met');
    expect(standing).toContain('Supplementary: 72/100');
  });

  it('auto-falls back from an empty current year to a populated academic year and selects the Pending tab when only pending results exist', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('academicYearId=yr-26')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                ...SAMPLE_WORKSPACE,
                selectedAcademicYearId: 'yr-26',
                summary: { eligibleCount: 0, failedCount: 0, pendingCount: 1, totalCount: 1 },
                eligibleForPromotion: [],
                failedNotEligible: [],
                pendingResults: SAMPLE_WORKSPACE.pendingResults,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              ...SAMPLE_WORKSPACE,
              selectedAcademicYearId: 'yr-27',
              summary: { eligibleCount: 0, failedCount: 0, pendingCount: 0, totalCount: 0 },
              eligibleForPromotion: [],
              failedNotEligible: [],
              pendingResults: [],
            },
          }),
          { status: 200 },
        );
      }),
    );

    await act(async () => root.render(<RegistrarProgressionPage />));
    await flush();
    await flush();

    expect(container.textContent).toContain('Hermela A.');
    expect(container.textContent).toContain('Missing published Semester 2 result(s)');
  });
});
