import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// Student / guardian Results: Test, Assignment, Final (60), Total per course; one overall rank; section and
// publication status; no letter grades or subject ranks.
const payload = vi.hoisted(() => ({ data: null as any }));
vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
vi.mock('@/lib/client-cache', () => ({
  showThenRefresh: async (_url: string, show: (body: unknown) => void) => {
    show({ data: payload.data });
    return { ok: true, data: { data: payload.data } };
  },
  invalidateClientCache: () => undefined,
  expireClientCache: vi.fn(),
}));

import { SemesterResultsView } from '../src/components/academics/semester-results-view';

const course = (over: Record<string, unknown>) => ({
  no: 1,
  subjectId: 'math',
  courseCode: 'MATH',
  subjectName: 'Mathematics',
  published: true,
  test: 12,
  assignment: 20,
  finalExam: 52,
  finalExamMax: 60,
  total: 84,
  maxTotal: 100,
  componentsMatchTotal: true,
  ...over,
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('SemesterResultsView', () => {
  it('shows the assessment breakdown, section, publication status and one overall rank', async () => {
    payload.data = {
      studentId: 's1',
      options: [{ academicYearId: 'ay', academicYear: '2026/2027', gradeName: 'Grade 9', isCurrent: true }],
      selection: {
        academicYearId: 'ay',
        academicYear: '2026/2027',
        gradeName: 'Grade 9',
        sectionName: '9A',
        semester: 'Semester 1',
        semesters: [
          { semester: 'Semester 1', hasPublishedResults: true },
          { semester: 'Semester 2', hasPublishedResults: false },
        ],
      },
      summary: {
        academicYear: '2026/2027',
        semester: 'Semester 1',
        totalSubjects: 2,
        publishedSubjects: 2,
        publicationStatus: 'Published',
        totalMarksObtained: 133,
        maximumPossibleMarks: 200,
        semesterAverage: 66.5,
        isComplete: true,
        overallRank: 4,
        rankedStudents: 38,
        rankingScope: 'Grade',
      },
      courses: [
        course({}),
        course({ no: 2, subjectId: 'eng', courseCode: 'ENG', subjectName: 'English', test: 0, assignment: 0, finalExam: 34, total: 49, componentsMatchTotal: false }),
      ],
    };
    await act(async () => root.render(<SemesterResultsView studentId="s1" />));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const text = container.textContent ?? '';

    expect(text).toContain('Final Exam (60)');
    expect(text).toContain('Section 9A');
    expect(text).toContain('Published');
    expect(text).toMatch(/Overall rank\s*4\s*\/\s*38/);
    const mathRow = [...container.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes('Mathematics'))!;
    expect([...mathRow.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['1', 'MathematicsMATH', '12', '20', '52', '84']);
    // A course mixing an earlier old-structure examination says so instead of showing parts that do not add up.
    expect(text).toContain('Includes an earlier examination marked before Test and Assignment were used');
    expect(text).not.toMatch(/letter grade|Subject rank|Midterm/i);
  });

  it('displays Previous school status and PREVIOUS SCHOOL source label on transfer Semester 1 rows', async () => {
    payload.data = {
      studentId: 's-tx',
      options: [{ academicYearId: 'ay', academicYear: '2026/2027', gradeName: 'Grade 9', isCurrent: true }],
      selection: {
        academicYearId: 'ay',
        academicYear: '2026/2027',
        gradeName: 'Grade 9',
        sectionName: 'A',
        semester: 'Semester 1',
        semesters: [
          { semester: 'Semester 1', hasPublishedResults: true },
          { semester: 'Semester 2', hasPublishedResults: false },
        ],
      },
      summary: {
        academicYear: '2026/2027',
        semester: 'Semester 1',
        totalSubjects: 1,
        publishedSubjects: 1,
        publicationStatus: 'PreviousSchool',
        schoolName: 'Bole Academy',
        totalMarksObtained: 45,
        maximumPossibleMarks: 50,
        semesterAverage: 90,
        isComplete: true,
        overallRank: null,
        rankedStudents: 0,
        rankingScope: 'Grade',
      },
      courses: [
        course({
          test: null,
          assignment: null,
          finalExam: null,
          total: 45,
          maxTotal: 50,
          previousSchool: true,
          schoolName: 'Bole Academy',
          sourceType: 'TransferHistorical',
          componentsMatchTotal: true,
        }),
      ],
    };
    await act(async () => root.render(<SemesterResultsView studentId="s-tx" />));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const text = container.textContent ?? '';

    expect(text).toContain('Previous School');
    expect(text).toContain('PREVIOUS SCHOOL');
    expect(text).toContain('Bole Academy');
  });
});
