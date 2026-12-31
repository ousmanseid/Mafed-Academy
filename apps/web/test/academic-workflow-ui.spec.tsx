import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const deptMock = vi.hoisted(() => ({
  moderationBatches: [] as any[],
  approved: [] as string[],
}));

const gradeMock = vi.hoisted(() => ({
  academics: {
    submissions: [
      {
        id: 'sub-gh-1',
        examinationName: 'Semester 1 Final',
        subjectName: 'Mathematics',
        sectionName: 'Section 9A',
        submittedByName: 'Teacher Abebe',
        studentCount: 1,
        averageScore: 92,
        status: 'SubjectApproved',
        isSelfSubmission: false,
        approvals: [],
      },
    ],
    sectionSummaries: [],
  },
}));

const teacherMock = vi.hoisted(() => ({
  submissions: [
    {
      id: 'asgn-sub-1',
      assignmentId: 'asgn-1',
      assignmentTitle: 'Algebra Set 1',
      maxScore: 20,
      sectionName: 'Section 9A',
      subjectName: 'Mathematics',
      studentCode: 'MAF-09-001',
      studentName: 'Selam A',
      versionNo: 1,
      submittedAt: '2026-12-10T10:00:00.000Z',
      isLate: false,
      status: 'Pending Review',
      score: null,
      comment: null,
      files: [],
    },
  ],
  coursework: [{ id: 'asgn-1', title: 'Algebra Set 1', sectionName: 'Section 9A' }],
  loadSubmissions: vi.fn(async () => []),
  gradeSubmission: vi.fn(async () => ({})),
}));

const studentMock = vi.hoisted(() => ({
  assignments: [
    {
      id: 'asgn-1',
      subjectName: 'Mathematics',
      teacherName: 'Abebe T',
      title: 'Algebra Set 1',
      instructions: 'Solve all problems.',
      assignedDate: '2026-12-01',
      dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      maxScore: 20,
      allowLate: false,
      status: 'Published',
      learningMaterials: [],
      submission: {
        id: 'sub-1',
        versionNo: 1,
        submittedAt: '2026-12-10T10:00:00.000Z',
        isLate: false,
        status: 'ResubmissionRequested',
        teacherFeedback: 'Show steps for Q3',
        fileName: 'hw1.pdf',
        fileSize: '1 KB',
        files: [],
      },
    },
  ],
  submitAssignment: vi.fn(async () => ({ versionNo: 2, isLate: false })),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: any) => <a href={href}>{children}</a>,
}));
vi.mock('@/hooks/use-realtime-sync', () => ({ useRealtimeSync: () => undefined }));
vi.mock('@/components/layout/boundary-of-authority-card', () => ({
  PrivilegeBanner: () => <div />,
}));
vi.mock('@/components/teacher/grade-rank-review', () => ({
  GradeRankReview: () => <div />,
}));
vi.mock('@/lib/use-depthead-store', () => ({
  useDeptHeadStore: () => ({
    moderationBatches: deptMock.moderationBatches,
    loading: false,
    error: null,
    refresh: vi.fn(),
    reviewModerationBatch: async (id: string) => {
      deptMock.approved.push(id);
    },
  }),
}));
vi.mock('@/lib/use-gradehead-store', () => ({
  useGradeHeadStore: () => ({
    academics: gradeMock.academics,
    loading: false,
    error: null,
    refresh: vi.fn(),
    reviewGradeSubmission: vi.fn(),
  }),
}));
vi.mock('@/lib/use-teacher-store', () => ({
  useTeacherStore: () => ({
    submissions: teacherMock.submissions,
    coursework: teacherMock.coursework,
    loading: false,
    error: null,
    loadSubmissions: teacherMock.loadSubmissions,
    gradeSubmission: teacherMock.gradeSubmission,
  }),
}));
vi.mock('@/lib/use-student-store', () => ({
  STUDENT_UPLOAD_ACCEPT: '.pdf,.png,.jpg,.jpeg',
  STUDENT_UPLOAD_HINT: 'PDF/PNG/JPEG',
  useStudentStore: () => ({
    assignments: studentMock.assignments,
    submitAssignment: studentMock.submitAssignment,
  }),
}));

import TeacherDepartmentModerationPage from '../src/app/(authenticated)/teacher/department/moderation/page';
import TeacherGradeAcademicsPage from '../src/app/(authenticated)/teacher/grade/academics/page';
import TeacherSubmissionsPage from '../src/app/(authenticated)/teacher/submissions/page';
import StudentAssignmentsPage from '../src/app/(authenticated)/student/assignments/page';

describe('Connected Academic UI Controls', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    deptMock.approved = [];
    teacherMock.loadSubmissions.mockClear();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('allows Department Head Tier 1 approval on ReturnedToDeptHead mark batches', async () => {
    deptMock.moderationBatches = [
      {
        id: 'batch-ret-dh',
        versionNo: 2,
        examinationId: 'ex-1',
        examinationName: 'Semester 1 Final',
        subjectId: 'sub-math',
        subjectName: 'Mathematics',
        sectionId: 'sec-9a',
        sectionName: 'Section 9A',
        submittedByUserId: 'teacher-1',
        submittedByName: 'Abebe T',
        isSelfSubmission: false,
        status: 'ReturnedToDeptHead',
        submittedAt: '2026-12-10T10:00:00.000Z',
        studentCount: 1,
        averageScore: 92,
        approvals: [],
      },
    ];
    await act(async () => root.render(<TeacherDepartmentModerationPage />));
    expect(container.textContent).toContain('Sent back to you');
    expect(container.textContent).toContain('Sent back by the Head of Grade or Registrar');
    const approveBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Approve and send to Head of Grade'),
    );
    expect(approveBtn).toBeTruthy();
    await act(async () => approveBtn!.click());
    expect(deptMock.approved).toEqual(['batch-ret-dh']);
  });

  it('labels Head of Grade return dialog correctly for Department Head', async () => {
    await act(async () => root.render(<TeacherGradeAcademicsPage />));
    const returnBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Return'),
    );
    expect(returnBtn).toBeTruthy();
    await act(async () => returnBtn!.click());
    expect(container.textContent).toContain('Return to the Department Head');
    expect(container.textContent).not.toContain('Return to the Teacher');
  });

  it('exposes Not Submitted filter and Return for Revision action on Teacher Submissions', async () => {
    await act(async () => root.render(<TeacherSubmissionsPage />));
    expect(container.textContent).toContain('Return for Revision');
    const missingBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Not Submitted'),
    );
    expect(missingBtn).toBeTruthy();
    await act(async () => missingBtn!.click());
    expect(teacherMock.loadSubmissions).toHaveBeenCalledWith({
      assignmentId: undefined,
      includeMissing: true,
    });
  });

  it('removes 20% hardcoded label, highlights Resubmission Requested, and enables multi-file upload on Student Assignments', async () => {
    await act(async () => root.render(<StudentAssignmentsPage />));
    expect(container.textContent).not.toContain('20% term mark');
    expect(container.textContent).toContain('Resubmission Requested');
    expect(container.textContent).toContain('Show steps for Q3');
    const uploadBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Upload Submission'),
    );
    expect(uploadBtn).toBeTruthy();
    await act(async () => uploadBtn!.click());
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).toBeTruthy();
    expect(fileInput!.multiple).toBe(true);
  });
});
