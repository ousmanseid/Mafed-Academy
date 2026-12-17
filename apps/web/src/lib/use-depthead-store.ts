'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { extractApiError } from './api-error';
import { announceDataLoad, onDataRetry } from './section-loader';
import { invalidateClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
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
  /** ASSIGNED | AWAITING_ASSIGNMENT, from live teacher_assignment rows. */
  assignmentStatus?: 'ASSIGNED' | 'AWAITING_ASSIGNMENT' | string;
  /** Linked user account status (Active / PendingActivation / ...). */
  accountStatus?: string | null;
}

export interface DeptAssignmentOptionsData {
  departmentId: string;
  departmentName: string;
  subjects: Array<{ id: string; code: string; name: string }>;
  sections: Array<{
    id: string;
    name: string;
    gradeName: string;
    label: string;
    gradeId?: string;
    streamId?: string | null;
    streamName?: string | null;
    academicYearId?: string | null;
  }>;
  grades?: Array<{ id: string; name: string; gradeNumber?: number }>;
  streams?: Array<{ id: string; code: string; name: string }>;
  curricula?: Array<{
    id: string;
    academicYearId: string;
    gradeId: string;
    streamId: string | null;
    subjectId: string;
    subjectCode: string;
    subjectName: string;
    semester: string;
    weeklyPeriods: number;
    passingMark: number;
    maxMarks: number;
  }>;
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
  academicYearId?: string | null;
  subjects: { id: string; code: string; name: string }[];
  grades: { id: string; gradeNumber: number; name: string; requiresStream?: boolean }[];
  streams?: { id: string; code: string; name: string }[];
  academicYears: { id: string; code: string; name: string; isCurrent: boolean; status?: string }[];
  curricula: {
    id: string;
    academicYearId?: string;
    academicYearName: string;
    gradeId?: string;
    gradeName: string;
    streamId?: string | null;
    streamName: string;
    subjectId?: string;
    subjectCode: string;
    subjectName: string;
    semester?: string;
    weeklyPeriods: number;
    passingMark: number;
    maxMarks?: number;
    isActive?: boolean;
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

function getDeptHeadSlices(pathname: string | null): string[] {
  if (!pathname) {
    return ['overview', 'moderation', 'lessonReviews', 'faculty', 'assignmentOptions', 'timetables', 'curriculum', 'analytics', 'discrepancies'];
  }
  const sub = pathname.replace(/^\/(?:teacher\/department|department-head)/, '');
  if (sub.startsWith('/moderation')) return ['moderation'];
  if (sub.startsWith('/lesson-reviews')) return ['lessonReviews'];
  if (sub.startsWith('/faculty')) return ['faculty', 'assignmentOptions'];
  if (sub.startsWith('/timetables')) return ['timetables'];
  if (sub.startsWith('/curriculum')) return ['curriculum'];
  if (sub.startsWith('/analytics')) return ['analytics'];
  if (sub.startsWith('/discrepancies')) return ['discrepancies'];
  return ['overview'];
}

function useDeptHeadStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedSlicesRef = useRef<Set<string>>(new Set());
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

  const refresh = useCallback(
    async (force = false) => {
      if (!enabled) return;
      if (force) {
        loadedSlicesRef.current.clear();
        invalidateClientCache('/api/v1/depthead/');
      }
      const needed = getDeptHeadSlices(pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      const failedSections: string[] = [];
      try {
        const jobs: Array<Promise<void>> = [];
        for (const slice of needed) {
          if (slice === 'overview') {
            jobs.push(
              cachedSectionJson<DeptHeadOverviewData>('/api/v1/depthead/overview', { force }).then(
                ({ ok, data, error: errMsg }) => {
                  if (!ok || !data) {
                    failedSections.push('Overview');
                    setError(errMsg || 'Department Head appointment required.');
                  } else {
                    setOverview(data);
                    loadedSlicesRef.current.add('overview');
                  }
                },
              ),
            );
          } else if (slice === 'moderation') {
            jobs.push(
              cachedSectionJson<DeptModerationBatch[]>('/api/v1/depthead/moderation', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Moderation');
                  else {
                    if (Array.isArray(data)) setModerationBatches(data);
                    loadedSlicesRef.current.add('moderation');
                  }
                },
              ),
            );
          } else if (slice === 'lessonReviews') {
            jobs.push(
              cachedSectionJson<DeptLessonReviewItem[]>('/api/v1/depthead/lesson-reviews', {
                force,
              }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Lesson reviews');
                else {
                  if (Array.isArray(data)) setLessonReviews(data);
                  loadedSlicesRef.current.add('lessonReviews');
                }
              }),
            );
          } else if (slice === 'faculty') {
            jobs.push(
              cachedSectionJson<DeptFacultyItem[]>('/api/v1/depthead/faculty', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Faculty');
                  else {
                    if (Array.isArray(data)) setFaculty(data);
                    loadedSlicesRef.current.add('faculty');
                  }
                },
              ),
            );
          } else if (slice === 'assignmentOptions') {
            jobs.push(
              cachedSectionJson<DeptAssignmentOptionsData>('/api/v1/depthead/assignment-options', {
                force,
              }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Assignment options');
                else {
                  setAssignmentOptions(data);
                  loadedSlicesRef.current.add('assignmentOptions');
                }
              }),
            );
          } else if (slice === 'timetables') {
            jobs.push(
              cachedSectionJson<DeptTimetableSlot[]>('/api/v1/depthead/timetables', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Timetables');
                  else {
                    if (Array.isArray(data)) setTimetables(data);
                    loadedSlicesRef.current.add('timetables');
                  }
                },
              ),
            );
          } else if (slice === 'curriculum') {
            jobs.push(
              cachedSectionJson<DeptCurriculumState>('/api/v1/depthead/curriculum', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Curriculum');
                  else {
                    setCurriculum(data);
                    loadedSlicesRef.current.add('curriculum');
                  }
                },
              ),
            );
          } else if (slice === 'analytics') {
            jobs.push(
              cachedSectionJson<DeptAnalyticsItem[]>('/api/v1/depthead/analytics', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Analytics');
                  else {
                    if (Array.isArray(data)) setAnalytics(data);
                    loadedSlicesRef.current.add('analytics');
                  }
                },
              ),
            );
          } else if (slice === 'discrepancies') {
            jobs.push(
              cachedSectionJson<DeptDiscrepanciesData>('/api/v1/depthead/discrepancies', {
                force,
              }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Discrepancies');
                else {
                  setDiscrepancies(data);
                  loadedSlicesRef.current.add('discrepancies');
                }
              }),
            );
          }
        }
        await Promise.all(jobs);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to synchronize Department Head desk.');
      } finally {
        announceDataLoad({ source: 'depthead', failedSections });
        setLoading(false);
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('depthead', () => void refresh(true));
  }, [refresh, enabled]);

  const postJson = useCallback(
    async (url: string, body: unknown, method: 'POST' | 'PATCH' = 'POST') => {
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Request failed.'));
      }
      const data = await res.json();
      invalidateClientCache('/api/v1/depthead/');
      invalidateClientCache('/api/v1/teacher/');
      invalidateClientCache('/api/v1/academics/');
      invalidateClientCache('/api/v1/hr/');
      await refresh(true);
      return data;
    },
    [refresh],
  );

  const loadAssignmentOptions = useCallback(async (academicYearId?: string) => {
    const q = academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : '';
    const { ok, data } = await cachedSectionJson<DeptAssignmentOptionsData>(
      `/api/v1/depthead/assignment-options${q}`,
      { force: true },
    );
    if (ok && data) {
      setAssignmentOptions(data);
    }
    return data;
  }, []);

  const loadCurriculum = useCallback(
    async (filters?: { academicYearId?: string; gradeId?: string; streamId?: string; semester?: string }) => {
      const qs = new URLSearchParams();
      if (filters?.academicYearId) qs.set('academicYearId', filters.academicYearId);
      if (filters?.gradeId) qs.set('gradeId', filters.gradeId);
      if (filters?.streamId) qs.set('streamId', filters.streamId);
      if (filters?.semester) qs.set('semester', filters.semester);
      const query = qs.toString();
      const { ok, data } = await cachedSectionJson<DeptCurriculumState>(
        `/api/v1/depthead/curriculum${query ? `?${query}` : ''}`,
        { force: true },
      );
      if (ok && data) {
        setCurriculum(data);
      }
      return data;
    },
    [],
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
      streamId?: string;
      semester?: string;
      subjectId?: string;
      subjectCode?: string;
      subjectName?: string;
      weeklyPeriods: number;
      passingMark?: number;
      maxMarks?: number;
    }) => postJson('/api/v1/depthead/curriculum', payload),
    [postJson],
  );

  const updateCurriculumMapping = useCallback(
    (
      curriculumId: string,
      payload: {
        weeklyPeriods?: number;
        passingMark?: number;
        maxMarks?: number;
        semester?: string;
        isActive?: boolean;
      },
    ) => postJson(`/api/v1/depthead/curriculum/${curriculumId}`, payload, 'PATCH'),
    [postJson],
  );

  const assignTeacher = useCallback(
    (payload: {
      academicYearId?: string;
      gradeId?: string;
      sectionId: string;
      subjectId: string;
      employeeId: string;
      assignmentRole?: 'Primary' | 'CoTeacher';
    }) => postJson('/api/v1/depthead/assignments', payload),
    [postJson],
  );

  const reassignAssignment = useCallback(
    (
      assignmentId: string,
      payload: { employeeId?: string; assignmentRole?: 'Primary' | 'CoTeacher' },
    ) => postJson(`/api/v1/depthead/assignments/${assignmentId}`, payload, 'PATCH'),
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
    loadAssignmentOptions,
    loadCurriculum,
    reviewModerationBatch,
    reviewLessonPlan,
    addCurriculumMapping,
    updateCurriculumMapping,
    assignTeacher,
    reassignAssignment,
    deactivateAssignment,
  };
}

// One store per role section (mounted by the role's layout); see shared-role-store.tsx.
const sharedDeptHeadStore = createSharedRoleStore(
  useDeptHeadStoreState,
  (store) => void store.refresh(true),
  {
    domains: ['academics', 'results', 'notifications'],
    refresh: (store) => void store.refresh(true),
  },
);
export const DeptHeadStoreProvider = sharedDeptHeadStore.Provider;
export const useDeptHeadStore = sharedDeptHeadStore.useStore;
