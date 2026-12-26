import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));

import { ResultRegister } from '../src/components/academics/result-register';
import { StudentYearTable } from '../src/components/academics/year-results-table';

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

/** The transferred student after Semester 2: 45/50 and 80/100 came from the previous school, with its own rank. */
const TRANSFER = {
  ...SAMPLE_TABLE.students[1]!,
  subjects: [
    { ...SAMPLE_TABLE.students[1]!.subjects[0]!, s2: { value: 82, state: 'published', origin: 'mafed' }, average: 86 },
    { ...SAMPLE_TABLE.students[1]!.subjects[1]!, s2: { value: 88, state: 'published', origin: 'mafed' }, average: 88 },
  ],
  semester1: { ...SAMPLE_TABLE.students[1]!.semester1, previousSchool: { schoolName: 'Hawassa Prep', total: 125, maxTotal: 150, average: 83.33, rank: '4' } },
  semester2: { ...SAMPLE_TABLE.students[1]!.semester2, total: 170, average: 85, entered: 2, complete: true, gradeRank: 2, sectionRank: 2, publicationStatus: 'Published' },
  yearly: { total: 167.33, average: 83.67, complete: true, gradeRank: 2, sectionRank: 2, averageBasis: 'with_previous_school' },
};
const extra = { previousSchool: null, outcome: 'Pending', promotionStatus: 'None', mathematicsAverage: null, passMark: 50, waitingFor: [] };
const REGISTER = {
  registers: [{ id: 'r1', academicYearId: 'ay-1', academicYearName: '2026/2027', isCurrentYear: true, gradeId: 'g-9', gradeName: 'Grade 9', students: 2 }],
  register: { id: 'r1', academicYearId: 'ay-1', academicYearName: '2026/2027', isCurrentYear: true, gradeId: 'g-9', gradeName: 'Grade 9', students: 2 },
  subjects: SAMPLE_TABLE.subjects,
  allSubjects: SAMPLE_TABLE.subjects,
  sections: SAMPLE_TABLE.sections,
  rows: [{ ...SAMPLE_TABLE.students[0], ...extra }, { ...TRANSFER, ...extra }],
  total: 2,
  page: 1,
  pageSize: 10,
  semesters: SAMPLE_TABLE.semesters,
  summary: { students: 2, passed: 0, failed: 0, pending: 2, published: 0 },
};
const cellsOf = (tr: Element) => [...tr.children].map((c) => c.textContent?.trim());

describe('One results table per student', () => {
  it('shows one register with a TOTAL and RANK per student, and sends a complete semester to the Registrar', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/api/v1/gradehead/registers')) return new Response(JSON.stringify({ success: true, data: REGISTER }), { status: 200 });
      if (url.includes('/api/v1/gradehead/consolidated/forward') && init?.method === 'POST') {
        return new Response(JSON.stringify({ success: true, data: { forwarded: 2 } }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await act(async () => root.render(<ResultRegister mode="gradehead" />));
    await flush();

    const text = container.textContent ?? '';
    expect(text.split('Abebe Kebede')).toHaveLength(2);
    expect(text.split('Mekdes Hailu')).toHaveLength(2);
    expect(container.querySelectorAll('tr[data-total="total"]')).toHaveLength(2);
    expect(container.querySelectorAll('tr[data-total="section"]')).toHaveLength(2);
    expect(text).toContain('45 / 50'); // the previous school's mark on its own scale

    const forward = container.querySelector('[data-testid="forward-semester-btn"]') as HTMLButtonElement;
    expect(forward.disabled).toBe(false);
    await act(async () => { forward.click(); });
    await flush();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/gradehead/consolidated/forward', expect.objectContaining({ method: 'POST' }));
  });

  it('shows a transferred student both semesters in one table, the reported total and rank, and the annual average', async () => {
    await act(async () => root.render(<StudentYearTable row={TRANSFER as any} subjects={SAMPLE_TABLE.subjects} sectionSize={2} gradeSize={2} />));
    expect(container.querySelectorAll('table')).toHaveLength(1);
    expect(cellsOf(container.querySelector('thead tr')!)).toEqual(['Subject', 'Semester 1', 'Semester 2', 'Annual Average']);
    const math = cellsOf(container.querySelector('tbody tr')!);
    expect(math[1]).toContain('45 / 50');
    expect(math[1]).toContain('Previous school: Hawassa Prep');
    expect(math.slice(2)).toEqual(['82', '86']);
    expect(cellsOf(container.querySelector('tr[data-total="total"]')!)).toEqual(['TOTAL', '125 / 150', '170', '167.33']);
    expect(cellsOf(container.querySelector('tr[data-total="average"]')!).slice(2)).toEqual(['85', '83.67']);
    expect(cellsOf(container.querySelector('tr[data-total="section"]')!)[1]).toContain('4');
    expect(container.textContent).toContain('The annual average uses both semesters.');
  });
});
