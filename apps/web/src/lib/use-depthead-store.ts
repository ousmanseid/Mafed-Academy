'use client';

import { useState, useEffect, useCallback } from 'react';
import { extractApiError } from './api-error';
import { createSectionLoader, onDataRetry } from './section-loader';
import { createSharedRoleStore } from './shared-role-store';

export interface DeptHeadOverviewData {
  appointment: {
    id: string;
    departmentId: string;
    departmentName: string;
    departmentCode: string;
    startDate: string;
    endDate: string;
  };
  metrics: {
    facultyCount: number;
    subjectsCount: number;
    pendingModerationCount: number;
    approvedModerationCount: number;
    pendingLessonReviewsCount: number;
    totalLessonPlansCount: number;
    averageScorePercent: number;
    unassignedFacultyCount?: number;
    subjectCoveragePercent?: number;
    uncoveredSlotsCount?: number;
  };
}

export interface DeptModerationBatch {
  id: string;
  versionNo?: number;
  examinationId: string;
  examinationName: string;
  subjectId: string;
  subjectName: string;
  sectionId: string;
  sectionName: string;
  submittedByUserId: string;
  submittedByName: string;
  isSelfSubmission: boolean;
  status: string;
  submittedAt: string;
  studentCount: number;
  averageScore: number;
  components?: { id: string; name: string; maxScore: number; weightPercent: number }[];
  lines?: {
    id: string;
    studentEnrollmentId: string;
    studentCode: string;
    studentName: string;
    totalWeightedScore: number;
    componentBreakdown?: Record<string, { name?: string; rawScore?: number; maxScore?: number; weight?: number; weightedScore?: number }>;
  }[];
  approvals: {
    id?: string;
    approvalStage: string;
    decision: string;
    comments?: string | null;
    approverName?: string;
    createdAt: string;
  }[];
}

export interface DeptLessonReviewItem {
  id: string;
  title: string;
  weekNumber: number;
  objectives: string;
  materialsSummary: string;
  status: string;
  teacherName: string;
  teacherEmployeeCode: string;
  isSelfPlan: boolean;
  subjectName: string;
  sectionName: string;
  reviewComment?: string | null;
  reviewedAt?: string | null;
  updatedAt: string;
}

export interface DeptFacultyItem {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  email: string;
  teachingMajor?: string | null;
  qualifiedSubjectIds?: string[];
  qualifiedSubjectNames?: string[];
  subjects: string[];
  sections: string[];
  assignments?: Array<{
    id: string;
    academicYearId: string;
    sectionId: string;
    sectionLabel: string;
    subjectId: string;
    subjectName: string;
    assignmentRole: string;
  }>;
  activeAssignmentCount?: number;
  maxWorkload?: number;
}

export interface DeptAssignmentOptionsData {
  departmentId: string;
  departmentName: string;
  subjects: Array<{ id: string; code: string; name: string }>;
  sections: Array<{ id: string; name: string; gradeName: string; label: string }>;
  academicYears: Array<{ id: string; name: string; isActive: boolean }>;
  faculty: DeptFacultyItem[];
  coverage?: {
    totalExpectedSlots: number;
    coveredSlotsCount: number;
    coveragePercent: number;
    uncoveredSlots: Array<{
      sectionId: string;
      sectionLabel: string;
      subjectId: string;
      subjectCode: string;
      subjectName: string;
    }>;
    duplicateAssignments: Array<{
      key: string;
      sectionLabel: string;
      subjectName: string;
      teachers: string[];
    }>;
    teachersWithoutAssignments: Array<{
      employeeId: string;
      employeeCode: string;
      fullName: string;
      teachingMajor?: string | null;
    }>;
  };
}

export interface DeptTimetableSlot {
  id: string;
  dayOfWeek: number;
  periodNo: number;
  startTime: string;
  endTime: string;
  subjectName: string;
  sectionName: string;
  teacherName: string;
  roomCode: string;
  termName: string;
}

export interface DeptCurriculumState {
  subjects: { id: string; code: string; name: string }[];
  grades: { id: string; gradeNumber: number; name: string }[];
  academicYears: { id: string; code: string; name: string; isCurrent: boolean }[];
  curricula: {
    id: string;
    academicYearName: string;
    gradeName: string;
    streamName: string;
    subjectCode: string;
    subjectName: string;
    weeklyPeriods: number;
    passingMark: number;
  }[];
}

export interface DeptAnalyticsItem {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  assessedCount: number;
  averagePercent: number;
  passRatePercent: number;
}

export interface DeptDiscrepanciesData {
  corrections: {
    id: string;
    subjectName: string;
    studentCode: string;
    studentName: string;
    proposedScore: number;
    reason: string;
    status: string;
    createdAt: string;
  }[];
  returnedSubmissions: {
    id: string;
    examinationName: string;
    subjectName: string;
    status: string;
    latestComment: string | null;
    submittedAt: string;
  }[];
}

function useDeptHeadStoreState(enabled = true) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<DeptHeadOverviewData | null>(null);
  const [moderationBatches, setModerationBatches] = useState<DeptModerationBatch[]>([]);
  const [lessonReviews, setLessonReviews] = useState<DeptLessonReviewItem[]>([]);
  const [faculty, setFaculty] = useState<DeptFacultyItem[]>([]);
  const [timetables, setTimetables] = useState<DeptTimetableSlot[]>([]);
  const [curriculum, setCurriculum] = useState<DeptCurriculumState>({
    subjects: [],
    grades: [],
    academicYears: [],
    curricula: [],
  });
  const [analytics, setAnalytics] = useState<DeptAnalyticsItem[]>([]);
  const [assignmentOptions, setAssignmentOptions] = useState<DeptAssignmentOptionsData | null>(null);
  const [discrepancies, setDiscrepancies] = useState<DeptDiscrepanciesData>({
    corrections: [],
    returnedSubmissions: [],
  });

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sections = createSectionLoader('depthead');
    try {
      const [ovRes, modRes, lrRes, facRes, optRes, ttRes, curRes, anaRes, discRes] = await Promise.all([
        sections.fetch('/api/v1/depthead/overview', 'Overview'),
        sections.fetch('/api/v1/depthead/moderation', 'Moderation'),
        sections.fetch('/api/v1/depthead/lesson-reviews', 'Lesson reviews'),
        sections.fetch('/api/v1/depthead/faculty', 'Faculty'),
        sections.fetch('/api/v1/depthead/assignment-options', 'Assignment options'),
        sections.fetch('/api/v1/depthead/timetables', 'Timetables'),
        sections.fetch('/api/v1/depthead/curriculum', 'Curriculum'),
        sections.fetch('/api/v1/depthead/analytics', 'Analytics'),
        sections.fetch('/api/v1/depthead/discrepancies', 'Discrepancies'),
      ]);

      if (!ovRes.ok) {
        setError(await extractApiError(ovRes, 'Department Head appointment required.'));
      } else {
        setOverview(await ovRes.json());
      }

      if (modRes.ok) {
        const d = await modRes.json();
        if (Array.isArray(d)) setModerationBatches(d);
      }
      if (lrRes.ok) {
        const d = await lrRes.json();
        if (Array.isArray(d)) setLessonReviews(d);
      }
      if (facRes.ok) {
        const d = await facRes.json();
        if (Array.isArray(d)) setFaculty(d);
      }
      if (optRes.ok) {
        setAssignmentOptions(await optRes.json());
      }
      if (ttRes.ok) {
        const d = await ttRes.json();
        if (Array.isArray(d)) setTimetables(d);
      }
      if (curRes.ok) {
        setCurriculum(await curRes.json());
      }
      if (anaRes.ok) {
        const d = await anaRes.json();
        if (Array.isArray(d)) setAnalytics(d);
      }
      if (discRes.ok) {
        setDiscrepancies(await discRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to synchronize Department Head desk.');
    } finally {
      await sections.report();
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return onDataRetry('depthead', () => void refresh());
  }, [refresh, enabled]);

  const postJson = useCallback(
    async (url: string, body: unknown) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Request failed.'));
      }
      const data = await res.json();
      await refresh();
      return data;
    },
    [refresh],
  );

  const reviewModerationBatch = useCallback(
    (markSubmissionId: string, decision: 'Approved' | 'Returned', comments?: string) =>
      postJson('/api/v1/depthead/moderation', { markSubmissionId, decision, comments }),
    [postJson],
  );

  const reviewLessonPlan = useCallback(
    (lessonPlanId: string, decision: 'Approved' | 'RevisionRequested', reviewComment?: string) =>
      postJson('/api/v1/depthead/lesson-reviews', { lessonPlanId, decision, reviewComment }),
    [postJson],
  );

  const addCurriculumMapping = useCallback(
    (payload: {
      academicYearId?: string;
      gradeId: string;
      subjectId?: string;
      subjectCode?: string;
      subjectName?: string;
      weeklyPeriods: number;
      passingMark?: number;
    }) => postJson('/api/v1/depthead/curriculum', payload),
    [postJson],
  );

  const assignTeacher = useCallback(
    (payload: {
      academicYearId?: string;
      sectionId: string;
      subjectId: string;
      employeeId: string;
      assignmentRole?: 'Primary' | 'CoTeacher';
    }) => postJson('/api/v1/depthead/assignments', payload),
    [postJson],
  );

  const deactivateAssignment = useCallback(
    (assignmentId: string) =>
      postJson(`/api/v1/depthead/assignments/${assignmentId}/deactivate`, {}),
    [postJson],
  );

  return {
    loading,
    error,
    refresh,
    overview,
    moderationBatches,
    lessonReviews,
    faculty,
    assignmentOptions,
    timetables,
    curriculum,
    analytics,
    discrepancies,
    reviewModerationBatch,
    reviewLessonPlan,
    addCurriculumMapping,
    assignTeacher,
    deactivateAssignment,
  };
}

// One store per role section (mounted by the role's layout); see shared-role-store.tsx.
const sharedDeptHeadStore = createSharedRoleStore(useDeptHeadStoreState, (store) => void store.refresh());
export const DeptHeadStoreProvider = sharedDeptHeadStore.Provider;
export const useDeptHeadStore = sharedDeptHeadStore.useStore;
