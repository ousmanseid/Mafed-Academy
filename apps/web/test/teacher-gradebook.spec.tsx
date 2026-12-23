import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parseMarkCell, fmtMark } from '../src/components/teacher/mark-cell';
import { subscribeToasts, __resetToasts, type ToastItem } from '../src/lib/toast';

// Teacher mark entry: one grid for every assessment, one Save for all of it, blanks stay blank.
const store = vi.hoisted(() => ({
  data: null as any,
  saved: [] as any[],
  submitted: [] as any[],
  saveError: null as string | null,
  lastSeen: undefined as any,
  answer: null as null | (() => Promise<any>),
}));
vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
vi.mock('@/lib/use-teacher-store', () => {
  // Stable functions, like the real store's useCallback-wrapped actions.
  const api = {
    loadGradebook: async () => (store.answer ? store.answer() : store.data),
    peekGradebook: () => store.lastSeen,
    saveAllDraftMarks: async (payload: any) => {
      if (store.saveError) throw new Error(store.saveError);
      store.saved.push(payload);
      return { saved: payload.entries.length, cleared: 0, students: 2 };
    },
    submitMarks: async (payload: any) => {
      store.submitted.push(payload);
      return {};
    },
    requestCorrection: async () => ({}),
  };
  return { useTeacherStore: () => api };
});

import TeacherGradebookPage from '../src/app/(authenticated)/teacher/gradebook/page';

const gradebook = (scores: Record<string, Record<string, number | null>>, extra: Record<string, unknown> = {}) => ({
  employeeId: 'emp',
  activeAssignment: { id: 'ta', sectionId: 'sec', subjectId: 'math', subjectName: 'Mathematics', sectionName: 'A', academicYearName: '2026/2027' },
  assignments: [{ id: 'ta', sectionId: 'sec', subjectId: 'math', subjectName: 'Mathematics', sectionName: 'A', academicYearName: '2026/2027' }],
  examinations: [{ id: 'ex', name: 'Semester 1 Final', status: 'Active', gradeId: 'g9', semester: 'Semester 1' }],
  activeExaminationId: 'ex',
  semester: 'Semester 1',
  marksOpen: true,
  structureProblem: null,
  components: [
    { id: 'T', name: 'Test', maxScore: 20, weightPercent: 20 },
    { id: 'A', name: 'Assignment', maxScore: 20, weightPercent: 20 },
    { id: 'F', name: 'Final Examination', maxScore: 60, weightPercent: 60 },
  ],
  roster: Object.entries(scores).map(([id, s], i) => ({
    studentEnrollmentId: id,
    studentCode: `MAF-${i + 1}`,
    studentName: id === 'e1' ? 'Abebe Kebede' : 'Sara Ali',
    scoresByComponent: Object.fromEntries(Object.entries(s).map(([c, v]) => [c, { rawScore: v, status: v === null ? 'NotEntered' : 'Draft' }])),
    weightedTotal: 0,
  })),
  submissions: [],
  isLocked: false,
  publication: null,
  ...extra,
});

let container: HTMLDivElement;
// Save/submit results are shown as toasts (bottom-right), not inside the page.
let toasts: ToastItem[] = [];
subscribeToasts((items) => {
  toasts = items;
});
const lastError = () => [...toasts].reverse().find((t) => t.kind === 'error')?.title ?? '';
let root: Root;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const input = (label: string) => container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
const button = (text: RegExp) => [...container.querySelectorAll('button')].find((b) => text.test(b.textContent ?? '')) as HTMLButtonElement;
const type = async (el: HTMLInputElement, value: string) => {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

beforeEach(async () => {
  __resetToasts();
  store.saved = [];
  store.submitted = [];
  store.saveError = null;
  window.localStorage.clear();
  window.confirm = () => true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('parseMarkCell', () => {
  it('treats blank as not entered and checks the range', () => {
    expect(parseMarkCell('', 20)).toEqual({ ok: true, score: null });
    expect(parseMarkCell(' 0 ', 20)).toEqual({ ok: true, score: 0 });
    expect(parseMarkCell('17.5', 20)).toEqual({ ok: true, score: 17.5 });
    expect(parseMarkCell('21', 20)).toEqual({ ok: false });
    expect(parseMarkCell('-1', 20)).toEqual({ ok: false });
    expect(fmtMark(52.5)).toBe('52.5');
  });
});

describe('Teacher gradebook page', () => {
  it('shows blanks for marks not entered and saves every changed cell in one call', async () => {
    store.data = gradebook({ e1: { T: 18, A: null, F: null }, e2: { T: null, A: null, F: null } });
    await act(async () => root.render(<TeacherGradebookPage />));
    await flush();

    expect(input('Test for Abebe Kebede').value).toBe('18');
    expect(input('Assignment for Abebe Kebede').value).toBe('');
    expect(container.textContent).toContain('2026/2027');
    expect(container.textContent).toContain('Semester 1');

    await type(input('Assignment for Abebe Kebede'), '17');
    await type(input('Final Examination for Abebe Kebede'), '52.5');
    await type(input('Test for Sara Ali'), '15');
    await act(async () => button(/Save draft \(3\)/).click());
    await flush();

    expect(store.saved).toHaveLength(1);
    expect(store.saved[0].entries).toEqual([
      { studentEnrollmentId: 'e1', assessmentComponentId: 'A', rawScore: 17 },
      { studentEnrollmentId: 'e1', assessmentComponentId: 'F', rawScore: 52.5 },
      { studentEnrollmentId: 'e2', assessmentComponentId: 'T', rawScore: 15 },
    ]);
  });

  it('blocks saving while a mark is out of range and keeps typed marks when the server refuses', async () => {
    store.data = gradebook({ e1: { T: null, A: null, F: null } });
    await act(async () => root.render(<TeacherGradebookPage />));
    await flush();
    await type(input('Final Examination for Abebe Kebede'), '75');
    expect(input('Final Examination for Abebe Kebede').getAttribute('aria-invalid')).toBe('true');
    await act(async () => button(/Save draft/).click());
    expect(store.saved).toHaveLength(0);
    expect(lastError()).toMatch(/out of range/);

    await type(input('Final Examination for Abebe Kebede'), '55');
    store.saveError = 'These marks are with the Department Head and cannot be changed now.';
    await act(async () => button(/Save draft/).click());
    await flush();
    expect(lastError()).toContain('Department Head');
    expect(input('Final Examination for Abebe Kebede').value).toBe('55');
  });

  it('enables Submit only when every student has every mark and nothing is unsaved', async () => {
    store.data = gradebook({ e1: { T: 18, A: 17, F: null } });
    await act(async () => root.render(<TeacherGradebookPage />));
    await flush();
    expect(button(/Submit for Department Head approval/).disabled).toBe(true);
    expect(container.textContent).toContain('1 student has missing marks.');

    await type(input('Final Examination for Abebe Kebede'), '50');
    expect(button(/Submit for Department Head approval/).disabled).toBe(true); // unsaved
    expect(container.textContent).toContain('Save your marks first.');
  });

  it('brings back marks typed before a refresh as unsaved (Submit stays off until they are saved)', async () => {
    store.data = gradebook({ e1: { T: 18, A: 17, F: null } });
    window.localStorage.setItem('mafed.gradebook.unsaved:ex:sec:math', JSON.stringify({ e1: { F: '50' } }));
    await act(async () => root.render(<TeacherGradebookPage />));
    await flush();
    expect(input('Final Examination for Abebe Kebede').value).toBe('50');
    expect(container.textContent).toContain('brought back');
    expect(button(/Save draft \(1\)/)).toBeTruthy();
    expect(button(/Submit for Department Head approval/).disabled).toBe(true);
  });

  it('shows the last seen sheet locked until the server answers, and keeps typing that was not saved', async () => {
    const key = 'mafed.gradebook.unsaved:ex:sec:math';
    // Last seen while it was locked; meanwhile it was returned to the teacher with a changed mark.
    store.lastSeen = gradebook({ e1: { T: 18, A: 17, F: null } }, { isLocked: true });
    store.data = gradebook({ e1: { T: 12, A: 17, F: null } });
    window.localStorage.setItem(key, JSON.stringify({ e1: { F: '50' } }));
    let answer!: (v: any) => void;
    store.answer = () => new Promise((r) => { answer = r; });
    try {
      await act(async () => root.render(<TeacherGradebookPage />));
      await flush();
      expect(input('Test for Abebe Kebede').value).toBe('18');
      expect(input('Test for Abebe Kebede').disabled).toBe(true);
      expect(window.localStorage.getItem(key)).toContain('50');

      await act(async () => answer(store.data));
      await flush();
      expect(input('Test for Abebe Kebede').value).toBe('12');
      expect(input('Test for Abebe Kebede').disabled).toBe(false);
      expect(input('Final Examination for Abebe Kebede').value).toBe('50');
    } finally {
      store.lastSeen = undefined;
      store.answer = null;
    }
  });

  it('is view-only when the examination is not open', async () => {
    store.data = gradebook({ e1: { T: 18, A: 17, F: 50 } }, { marksOpen: false, examinations: [{ id: 'ex', name: 'Semester 1 Final', status: 'Completed', gradeId: 'g9' }] });
    await act(async () => root.render(<TeacherGradebookPage />));
    await flush();
    expect(input('Test for Abebe Kebede').disabled).toBe(true);
    expect(button(/Save draft|All marks saved/)).toBeUndefined();
    expect(container.textContent).toContain('view only');
  });

  it('tells the teacher clearly when an examination is still in Draft status', async () => {
    store.data = gradebook(
      {},
      {
        activeExaminationId: null,
        examinations: [],
        draftExaminationNames: ['Semester 1 Final Examination'],
        marksOpen: false,
      },
    );
    await act(async () => root.render(<TeacherGradebookPage />));
    await flush();
    expect(container.textContent).toContain('Semester 1 Final Examination');
    expect(container.textContent).toContain('still in Draft status');
  });
});
