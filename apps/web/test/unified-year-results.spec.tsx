import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));

import { ClassYearResults, StudentYearResults } from '../src/components/academics/year-results-table';

const SAMPLE_TABLE = {
  academicYearId: 'ay-1',
  academicYearName: '2026/2027',
  gradeId: 'g-9',
  gradeName: 'Grade 9',
  sectionId: 'sec-a',
  sections: [{ id: 'sec-a', name: 'A', students: 2 }],
  years: [{ id: 'ay-1', name: '2026/2027', isCurrent: true }],
  grades: [{ id: 'g-9', name: 'Grade 9' }],
  includesPending: true,
  subjects: [
    { subjectId: 'math', code: 'MATH', name: 'Mathematics' },
    { subjectId: 'eng', code: 'ENG', name: 'English' },
  ],
  gradeCohortSize: 2,
  semesters: {
    semester1: {
      semester: 'Semester 1',
      examinations: [{ id: 'ex-1', name: 'Semester 1 Final', status: 'Active' }],
      primaryExaminationId: 'ex-1',
      totalCourses: 2,
      publishedCount: 0,
      gradeApprovedCount: 0,
      deptApprovedCount: 2,
      awaitingDeptCount: 0,
      withTeacherCount: 0,
      notSubmittedCount: 0,
      returnedCount: 0,
      completeStudents: 1,
      totalStudents: 1,
      readyToForward: true,
      readyToPublish: false,
      publicationStatus: 'DepartmentApproved',
      blockingReasons: [],
      sheets: [
        {
          sectionId: 'sec-a',
          sectionName: 'A',
          subjectId: 'math',
          subjectCode: 'MATH',
          subjectName: 'Mathematics',
          teacherName: 'Dawit T.',
          examinationId: 'ex-1',
          examinationName: 'Semester 1 Final',
          markSubmissionId: 'sub-math',
          status: 'SubjectApproved',
          expectedStudents: 1,
          submittedLines: 1,
          averageScore: 88,
          lastReturnComment: null,
        },
        {
          sectionId: 'sec-a',
          sectionName: 'A',
          subjectId: 'eng',
          subjectCode: 'ENG',
          subjectName: 'English',
          teacherName: 'Sara M.',
          examinationId: 'ex-1',
          examinationName: 'Semester 1 Final',
          markSubmissionId: 'sub-eng',
          status: 'SubjectApproved',
          expectedStudents: 1,
          submittedLines: 1,
          averageScore: 76,
          lastReturnComment: null,
        },
      ],
    },
    semester2: {
      semester: 'Semester 2',
      examinations: [],
      primaryExaminationId: null,
      totalCourses: 2,
      publishedCount: 0,
      gradeApprovedCount: 0,
      deptApprovedCount: 0,
      awaitingDeptCount: 0,
      withTeacherCount: 0,
      notSubmittedCount: 2,
      returnedCount: 0,
      completeStudents: 0,
      totalStudents: 2,
      readyToForward: false,
      readyToPublish: false,
      publicationStatus: 'NotStarted',
      blockingReasons: ['Mathematics (A) — marks not submitted'],
      sheets: [],
    },
  },
  students: [
    {
      enrollmentId: 'e-1',
      studentId: 's-1',
      studentCode: 'MAF-001',
      studentName: 'Abebe Kebede',
      sectionId: 'sec-a',
      sectionName: 'A',
      subjects: [
        {
          subjectId: 'math',
          s1: { value: 88, state: 'pending_approval', origin: 'mafed', components: { test: 18, assignment: 18, finalExam: 52, finalExamMax: 60 } },
          s2: { value: null, state: 'not_submitted', origin: 'mafed' },
          average: null,
        },
        {
          subjectId: 'eng',
          s1: { value: 76, state: 'pending_approval', origin: 'mafed' },
          s2: { value: null, state: 'not_submitted', origin: 'mafed' },
          average: null,
        },
      ],
      semester1: { total: 164, average: 82, subjects: 2, entered: 2, complete: true, gradeRank: 1, sectionRank: 1, includesPreviousSchool: false, publicationStatus: 'DepartmentApproved' },
      semester2: { total: null, average: null, subjects: 2, entered: 0, complete: false, gradeRank: null, sectionRank: null, includesPreviousSchool: false, publicationStatus: 'NotStarted' },
      yearly: { total: null, average: null, complete: false, gradeRank: null, sectionRank: null },
    },
    {
      enrollmentId: 'e-tx',
      studentId: 's-tx',
      studentCode: 'MAF-002',
      studentName: 'Mekdes Hailu',
      sectionId: 'sec-a',
      sectionName: 'A',
      subjects: [
        {
          subjectId: 'math',
          s1: { value: 90, state: 'previous_school', origin: 'previous_school', source: { score: 45, maxMarks: 50, schoolName: 'Hawassa Prep', readOnly: true } },
          s2: { value: null, state: 'not_submitted', origin: 'mafed' },
          average: null,
        },
        {
          subjectId: 'eng',
          s1: { value: 80, state: 'previous_school', origin: 'previous_school', source: { score: 80, maxMarks: 100, schoolName: 'Hawassa Prep', readOnly: true } },
          s2: { value: null, state: 'not_submitted', origin: 'mafed' },
          average: null,
        },
      ],
      semester1: { total: 170, rawTotal: 125, rawMaxTotal: 150, average: 83.33, subjects: 2, entered: 2, complete: true, gradeRank: null, sectionRank: null, includesPreviousSchool: true, publicationStatus: 'PreviousSchool' },
      semester2: { total: null, average: null, subjects: 2, entered: 0, complete: false, gradeRank: null, sectionRank: null, includesPreviousSchool: false, publicationStatus: 'NotStarted' },
      yearly: { total: null, average: null, complete: false, gradeRank: null, sectionRank: null },
    },
  ],
};

let container: HTMLDivElement;
let root: Root;

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });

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

describe('Unified ClassYearResults & StudentYearResults', () => {
  it('displays unified subject matrix, previous-school scale/label, opens student modal without losing class view, and forwards completed semester to Registrar', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/v1/gradehead/year-results')) {
        return new Response(JSON.stringify({ success: true, data: SAMPLE_TABLE }), { status: 200 });
      }
      if (url.includes('/api/v1/gradehead/consolidated/forward') && init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true, data: { forwarded: 2 } }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => root.render(<ClassYearResults mode="gradehead" />));
    await flush();

    const text = container.textContent ?? '';
    expect(text).toContain('Mathematics');
    expect(text).toContain('English');
    expect(text).toContain('Abebe Kebede');
    expect(text).toContain('Mekdes Hailu');
    expect(text).toContain('45 / 50'); // previous-school original mark & scale preserved
    expect(text).toContain('TRANSFER');

    // Open individual student record modal for Transfer student without leaving class table
    const txRow = [...container.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes('Mekdes Hailu')) as HTMLTableRowElement;
    await act(async () => { txRow.click(); });
    await flush();
    const modal = container.querySelector('[data-testid="student-record-modal"]')!;
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('PREVIOUS SCHOOL · Hawassa Prep');
    expect(modal.textContent).toContain('45 / 50');
    expect(container.querySelector('[data-testid="unified-class-table"]')).toBeTruthy();

    // Forward Semester 1 to Registrar
    const fwdBtn = container.querySelector('[data-testid="forward-semester-btn"]') as HTMLButtonElement;
    expect(fwdBtn.disabled).toBe(false);
    await act(async () => { fwdBtn.click(); });
    await flush();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/gradehead/consolidated/forward',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('renders unified StudentYearResults with publication status and previous-school read-only badge', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              years: [{ id: 'ay-1', name: '2026/2027', isCurrent: true }],
              table: {
                academicYearName: '2026/2027',
                gradeName: 'Grade 9',
                subjects: SAMPLE_TABLE.subjects,
                student: SAMPLE_TABLE.students[1],
                sectionSize: 2,
                gradeCohortSize: 2,
              },
            },
          }),
          { status: 200 },
        ),
      ),
    );

    await act(async () => root.render(<StudentYearResults studentId="s-tx" />));
    await flush();

    const text = container.textContent ?? '';
    expect(text).toContain('Sem. 1: Previous School');
    expect(text).toContain('PREVIOUS SCHOOL · Hawassa Prep');
    expect(text).toContain('45 / 50');
    expect(text).toContain('125 / 150');
  });
});
