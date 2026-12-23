import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const submission = {
  id: 'sub-1', versionNo: 1, examinationId: 'e1', examinationName: 'Semester 1 Final', sectionId: 's1', sectionName: 'Grade 9-A',
  subjectId: 'm', subjectName: 'Mathematics', submittedByName: 'Hana', status: 'SubjectApproved', studentCount: 2, averageScore: 71.5,
  isSelfSubmission: false, submittedAt: new Date().toISOString(), approvals: [],
};
vi.mock('@/lib/use-gradehead-store', () => ({
  useGradeHeadStore: () => ({
    academics: { submissions: [submission], sectionSummaries: [], examPackages: [] },
    loading: false, error: null, reviewGradeSubmission: vi.fn(), refresh: vi.fn(),
  }),
}));
vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
vi.mock('@/components/teacher/grade-rank-review', () => ({ GradeRankReview: () => null }));
vi.mock('@/components/academics/consolidated-results-view', () => ({ ConsolidatedResultsView: () => null }));
vi.mock('@/components/academics/year-results-table', () => ({ ClassYearResults: () => null }));

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.unstubAllGlobals();
});

describe('Head of Grade academics: student marks load when a submission is expanded', () => {
  it('fetches the lines once, on expand, and shows them', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true, data: { submissionId: 'sub-1', lines: [
      { id: 'l1', studentCode: 'MAFED/1', studentName: 'Abel Kebede', totalWeightedScore: 80 },
      { id: 'l2', studentCode: 'MAFED/2', studentName: 'Sara Ali', totalWeightedScore: 63 },
    ] } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { default: Page } = await import('../src/app/(authenticated)/teacher/grade/academics/page');
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root!.render(<Page />); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(host.textContent).not.toContain('Abel Kebede');

    const toggle = [...host.querySelectorAll('button')].find((b) => b.querySelector('svg') && /details|marks|view|show/i.test(b.textContent ?? ''))
      ?? [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === '' || /expand/i.test(b.getAttribute('aria-label') ?? ''));
    expect(toggle).toBeTruthy();
    await act(async () => { toggle!.click(); });
    for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve(); });
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/gradehead/academics/submissions/sub-1/lines', { cache: 'no-store' });
    expect(host.textContent).toContain('Abel Kebede');
    expect(host.textContent).toContain('63%');

    // Collapsing and opening again does not fetch a second time.
    await act(async () => { toggle!.click(); });
    await act(async () => { toggle!.click(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
