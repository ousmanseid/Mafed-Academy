'use client';

import { useState, useEffect, useCallback } from 'react';
import { extractApiError } from './api-error';
import { createSectionLoader, onDataRetry } from './section-loader';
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

function useGradeHeadStoreState(enabled = true) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
      attendanceRatePercent: number;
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
      guardianName: string;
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

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sections = createSectionLoader('gradehead');
    try {
      const [ovRes, caseRes, acadRes, probRes, attRes, secRes, houseRes, confRes] =
        await Promise.all([
          sections.fetch('/api/v1/gradehead/overview', 'Overview'),
          sections.fetch('/api/v1/gradehead/cases', 'Cases'),
          sections.fetch('/api/v1/gradehead/academics', 'Academics'),
          sections.fetch('/api/v1/gradehead/probation', 'Probation'),
          sections.fetch('/api/v1/gradehead/attendance', 'Attendance'),
          sections.fetch('/api/v1/gradehead/sections', 'Sections'),
          sections.fetch('/api/v1/gradehead/houses', 'Houses'),
          sections.fetch('/api/v1/gradehead/conferences', 'Conferences'),
        ]);

      if (!ovRes.ok) {
        setError(await extractApiError(ovRes, 'Head of Grade appointment required.'));
      } else {
        setOverview(await ovRes.json());
      }

      if (caseRes.ok) {
        const d = await caseRes.json();
        if (Array.isArray(d?.cases)) setCases(d.cases);
        if (Array.isArray(d?.students)) setCaseStudents(d.students);
        if (Array.isArray(d?.academicYears)) setAcademicYears(d.academicYears);
      }
      if (acadRes.ok) setAcademics(await acadRes.json());
      if (probRes.ok) setProbation(await probRes.json());
      if (attRes.ok) setAttendance(await attRes.json());
      if (secRes.ok) setSectionsState(await secRes.json());
      if (houseRes.ok) setHouses(await houseRes.json());
      if (confRes.ok) setConferencesState(await confRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to synchronize Head of Grade desk.');
    } finally {
      await sections.report();
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return onDataRetry('gradehead', () => void refresh());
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
      await refresh();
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
const sharedGradeHeadStore = createSharedRoleStore(useGradeHeadStoreState, (store) => void store.refresh());
export const GradeHeadStoreProvider = sharedGradeHeadStore.Provider;
export const useGradeHeadStore = sharedGradeHeadStore.useStore;
