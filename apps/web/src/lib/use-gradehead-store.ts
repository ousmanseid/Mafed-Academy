'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { extractApiError } from './api-error';
import { announceDataLoad, onDataRetry } from './section-loader';
import { expireClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
import { createSharedRoleStore } from './shared-role-store';

export interface GradeHeadOverviewData {
  appointment: {
    id: string;
    gradeId: string;
    gradeName: string;
    gradeNumber: number | null;
    startDate: string;
    endDate: string;
  };
  metrics: {
    enrolledStudentsCount: number;
    sectionsCount: number;
    openDisciplinaryCasesCount: number;
    activeProbationCount: number;
    pendingGradeMarkApprovals: number;
    pendingDeptHeadStageCount?: number;
    pendingConferencesCount: number;
    assignmentCoveragePercent?: number;
    uncoveredSubjectSlotsCount?: number;
    cohortAttendanceRate: number;
  };
}

export interface GradeCaseItem {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  severity: string;
  status: string;
  summary: string;
  createdAt: string;
}

export interface GradeProbationCaseItem {
  id: string;
  studentEnrollmentId: string;
  studentCode: string;
  studentName: string;
  triggerReason: string;
  averageScore: number | null;
  absencePercent: number | null;
  status: string;
  interventionPlan: string;
  createdAt: string;
}

export interface GradeHouseLeaderboard {
  leaderboard: { houseName: string; totalPoints: number }[];
  records: {
    id: string;
    houseName: string;
    category: string;
    points: number;
    prefectTitle?: string | null;
    reason: string;
    awardedAt: string;
  }[];
  sections: { id: string; name: string }[];
}

function getGradeHeadSlices(pathname: string | null): string[] {
  if (!pathname) {
    return ['overview', 'cases', 'academics', 'probation', 'attendance', 'sections', 'houses', 'conferences'];
  }
  const sub = pathname.replace(/^\/(?:teacher\/grade|grade-head)/, '');
  if (sub.startsWith('/cases')) return ['cases'];
  if (sub.startsWith('/academics')) return ['academics'];
  if (sub.startsWith('/probation')) return ['probation'];
  if (sub.startsWith('/attendance')) return ['attendance'];
  if (sub.startsWith('/sections')) return ['sections'];
  if (sub.startsWith('/houses')) return ['houses'];
  if (sub.startsWith('/conferences')) return ['conferences'];
  return ['overview', 'academics', 'attendance', 'sections'];
}

function useGradeHeadStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedSlicesRef = useRef<Set<string>>(new Set());
  /** Slices whose data has been shown before (kept across refreshes; see `blocking` in refresh). */
  const seenSlicesRef = useRef<Set<string>>(new Set());
  const blockingLoadsRef = useRef(0);
  const [overview, setOverview] = useState<GradeHeadOverviewData | null>(null);
  const [cases, setCases] = useState<GradeCaseItem[]>([]);
  const [caseStudents, setCaseStudents] = useState<
    { studentId: string; studentEnrollmentId: string; studentCode: string; studentName: string }[]
  >([]);
  const [academicYears, setAcademicYears] = useState<{ id: string; name: string }[]>([]);
  const [academics, setAcademics] = useState<{
    submissions: {
      id: string;
      versionNo?: number;
      examinationName: string;
      sectionName: string;
      subjectName: string;
      submittedByName?: string;
      status: string;
      studentCount: number;
      averageScore: number;
      isSelfSubmission: boolean;
      /** The Director decides this sheet, because this Head of Grade may not. */
      withDirector?: boolean;
      submittedAt: string;
      lines?: {
        id: string;
        studentCode: string;
        studentName: string;
        totalWeightedScore: number;
      }[];
      approvals?: {
        id: string;
        approvalStage: string;
        decision: string;
        comments?: string | null;
        approverName?: string;
        createdAt: string;
      }[];
    }[];
    sectionSummaries: {
      sectionId: string;
      sectionName: string;
      submissionCount: number;
      subjectApprovedCount?: number;
      gradeApprovedCount: number;
      averageScore: number;
    }[];
    gradePackages?: {
      examinationId: string;
      examinationName: string;
      submittedCount: number;
      subjectApprovedCount: number;
      gradeApprovedCount: number;
      publishedCount: number;
      returnedCount: number;
      latestPublicationVersion: number | null;
    }[];
    teacherCoverage?: {
      totalExpectedSlots: number;
      coveredSlotsCount: number;
      coveragePercent: number;
      uncoveredSlots: {
        sectionId: string;
        sectionName: string;
        subjectId: string;
        subjectName: string;
      }[];
    };
    approvalHistory?: {
      id: string;
      submissionId: string;
      examinationName: string;
      sectionName: string;
      subjectName: string;
      approvalStage: string;
      decision: string;
      comments?: string | null;
      approverName?: string;
      createdAt: string;
    }[];
  }>({ submissions: [], sectionSummaries: [] });
  const [probation, setProbation] = useState<{
    cases: GradeProbationCaseItem[];
    students: { studentEnrollmentId: string; studentCode: string; studentName: string }[];
  }>({ cases: [], students: [] });
  const [attendance, setAttendance] = useState<{
    sections: {
      sectionId: string;
      sectionName: string;
      totalRecords: number;
      attendanceRatePercent: number | null; // null: no attendance recorded yet
      unexcusedAbsences: number;
      excusedAbsences: number;
      alertStudentsCount: number;
    }[];
    flaggedStudents: {
      studentEnrollmentId: string;
      studentCode?: string;
      studentName?: string;
      sectionName: string;
      absenceRatePercentage: number;
      thresholdStatus: string;
    }[];
  }>({ sections: [], flaggedStudents: [] });
  const [sectionsState, setSectionsState] = useState<{
    sections: {
      id: string;
      name: string;
      rawName: string;
      streamName: string;
      roomCode: string;
      capacity: number;
      enrolledCount: number;
      maleCount: number;
      femaleCount: number;
    }[];
    enrollments: {
      id: string;
      studentCode: string;
      studentName: string;
      gender: string;
      sectionId: string | null;
    }[];
  }>({ sections: [], enrollments: [] });
  const [houses, setHouses] = useState<GradeHouseLeaderboard>({
    leaderboard: [],
    records: [],
    sections: [],
  });
  const [conferencesState, setConferencesState] = useState<{
    conferences: {
      id: string;
      studentId: string | null;
      studentCode: string;
      studentName: string;
      guardianName: string | null;
      proposedSlot: string;
      status: string;
      createdAt: string;
    }[];
    students: {
      studentId: string;
      studentCode: string;
      studentName: string;
      guardianPersonId: string | null;
    }[];
  }>({ conferences: [], students: [] });

  const refresh = useCallback(
    async (force = false, quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return;
      if (force) {
        for (const slice of loadedSlicesRef.current) seenSlicesRef.current.add(slice);
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/gradehead/');
      }
      const needed = getGradeHeadSlices(prefetchPath ?? pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        if (!prefetchPath) setLoading(false);
        return;
      }

      // The loading state is only for data that has never been on screen. A slice shown before keeps its
      // rows while it reloads (after a save, on retry, on a live event).
      const blocking = !quiet && needed.some((slice) => !seenSlicesRef.current.has(slice));
      if (blocking) {
        blockingLoadsRef.current += 1;
        setLoading(true);
      }
      const showError = prefetchPath ? () => undefined : setError;
      showError(null);
      const failedSections: string[] = [];
      try {
        const jobs: Array<Promise<void>> = [];
        for (const slice of needed) {
          if (slice === 'overview') {
            jobs.push(
              cachedSectionJson<GradeHeadOverviewData>('/api/v1/gradehead/overview', { force }).then(
                ({ ok, data, error: errMsg }) => {
                  if (!ok || !data) {
                    failedSections.push('Overview');
                    showError(errMsg || 'Head of Grade appointment required.');
                  } else {
                    setOverview(data);
                    loadedSlicesRef.current.add('overview');
                  }
                },
              ),
            );
          } else if (slice === 'cases') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/gradehead/cases', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Cases');
                else {
                  if (Array.isArray(data.cases)) setCases(data.cases);
                  if (Array.isArray(data.students)) setCaseStudents(data.students);
                  if (Array.isArray(data.academicYears)) setAcademicYears(data.academicYears);
                  loadedSlicesRef.current.add('cases');
                }
              }),
            );
          } else if (slice === 'academics') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/gradehead/academics', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Academics');
                else {
                  setAcademics(data);
                  loadedSlicesRef.current.add('academics');
                }
              }),
            );
          } else if (slice === 'probation') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/gradehead/probation', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Probation');
                else {
                  setProbation(data);
                  loadedSlicesRef.current.add('probation');
                }
              }),
            );
          } else if (slice === 'attendance') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/gradehead/attendance', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Attendance');
                  else {
                    setAttendance(data);
                    loadedSlicesRef.current.add('attendance');
                  }
                },
              ),
            );
          } else if (slice === 'sections') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/gradehead/sections', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Sections');
                else {
                  setSectionsState(data);
                  loadedSlicesRef.current.add('sections');
                }
              }),
            );
          } else if (slice === 'houses') {
            jobs.push(
              cachedSectionJson<GradeHouseLeaderboard>('/api/v1/gradehead/houses', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Houses');
                  else {
                    setHouses(data);
                    loadedSlicesRef.current.add('houses');
                  }
                },
              ),
            );
          } else if (slice === 'conferences') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/gradehead/conferences', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Conferences');
                  else {
                    setConferencesState(data);
                    loadedSlicesRef.current.add('conferences');
                  }
                },
              ),
            );
          }
        }
        await Promise.all(jobs);
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Unable to synchronize Head of Grade desk.');
      } finally {
        if (!prefetchPath) announceDataLoad({ source: 'gradehead', failedSections });
        if (blocking) blockingLoadsRef.current -= 1;
        if (blocking && blockingLoadsRef.current === 0) setLoading(false);
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('gradehead', () => void refresh(true));
  }, [refresh, enabled]);

  const sendJson = useCallback(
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
      void refresh(true, true); // confirmed by the server: reload in the background
      return data;
    },
    [refresh],
  );

  const createCase = useCallback(
    (payload: { studentId: string; academicYearId?: string; severity: string; summary: string }) =>
      sendJson('/api/v1/gradehead/cases', payload),
    [sendJson],
  );

  const transitionCase = useCallback(
    (caseId: string, newStatus: string, notes?: string) =>
      sendJson(`/api/v1/gradehead/cases/${caseId}/transition`, { newStatus, notes }),
    [sendJson],
  );

  const reviewGradeSubmission = useCallback(
    (markSubmissionId: string, decision: 'Approved' | 'Returned', comments?: string) =>
      sendJson('/api/v1/gradehead/academics', { markSubmissionId, decision, comments }),
    [sendJson],
  );

  const createProbationCase = useCallback(
    (payload: { studentEnrollmentId: string; triggerReason: string; interventionPlan: string; averageScore?: number }) =>
      sendJson('/api/v1/gradehead/probation', payload),
    [sendJson],
  );

  const updateProbationStatus = useCallback(
    (caseId: string, status: string, interventionPlan?: string) =>
      sendJson(`/api/v1/gradehead/probation/${caseId}`, { status, interventionPlan }, 'PATCH'),
    [sendJson],
  );

  const reassignSection = useCallback(
    (studentEnrollmentId: string, targetSectionId: string) =>
      sendJson('/api/v1/gradehead/sections', { studentEnrollmentId, targetSectionId }),
    [sendJson],
  );

  const awardHouseRecord = useCallback(
    (payload: { houseName: string; category?: string; points: number; prefectTitle?: string; reason: string; sectionId?: string }) =>
      sendJson('/api/v1/gradehead/houses', payload),
    [sendJson],
  );

  const scheduleConference = useCallback(
    (payload: { studentId: string; proposedSlot: string }) =>
      sendJson('/api/v1/gradehead/conferences', payload),
    [sendJson],
  );

  const updateConferenceStatus = useCallback(
    (id: string, status: 'Accepted' | 'Declined' | 'Completed') =>
      sendJson(`/api/v1/gradehead/conferences/${id}`, { status }, 'PATCH'),
    [sendJson],
  );

  return {
    loading,
    error,
    refresh,
    overview,
    cases,
    caseStudents,
    academicYears,
    academics,
    probation,
    attendance,
    sectionsState,
    houses,
    conferencesState,
    createCase,
    transitionCase,
    reviewGradeSubmission,
    createProbationCase,
    updateProbationStatus,
    reassignSection,
    awardHouseRecord,
    scheduleConference,
    updateConferenceStatus,
  };
}

// One store per role section (mounted by the role's layout); see shared-role-store.tsx.
const sharedGradeHeadStore = createSharedRoleStore(
  useGradeHeadStoreState,
  (store) => void store.refresh(true, true),
  {
    domains: ['academics', 'results', 'students', 'notifications'],
    refresh: (store) => void store.refresh(true, true),
  },
  '/teacher/grade',
);
export const GradeHeadStoreProvider = sharedGradeHeadStore.Provider;
export const useGradeHeadStore = sharedGradeHeadStore.useStore;
