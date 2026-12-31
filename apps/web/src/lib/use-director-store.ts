'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { extractApiError } from './api-error';
import { announceDataLoad, onDataRetry } from './section-loader';
import { expireClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
import { useFirstAnswer } from './first-answers';
import { createSharedRoleStore } from './shared-role-store';

export interface DirectorOverviewData {
  director: {
    fullName: string;
    email: string;
    phone: string;
    department: string;
    roleTitle: string;
    staffId: string;
    officeLocation: string;
  } | null;
  institutionalMetrics: any;
  dockets: {
    pendingHiringCount: number;
    pendingCorrectionsCount: number;
    pendingAppealsCount: number;
    escalatedDisciplinaryCount: number;
    activeAppointmentsCount: number;
    openRequestsCount: number;
    totalPendingApprovals: number;
  };
  pendingHiringPreview: any[];
  pendingCorrectionsPreview: any[];
}

export interface DirectorAppealsData {
  hiringDocket: {
    id: string;
    applicationCode: string;
    candidateName: string;
    vacancyTitle: string;
    department: string;
    interviewScore?: number;
    status: string;
    directorApprovalStatus: string;
    decisionReason?: string | null;
  }[];
  /**
   * Already-decided hiring files (read-only). After Director approval HR owns the contract and
   * onboarding; there is no further Director action, so these never carry Approve buttons.
   */
  hiringDecided?: {
    id: string;
    applicationCode: string;
    candidateName: string;
    vacancyTitle: string;
    department: string;
    status: string;
    decisionReason?: string | null;
  }[];
  correctionRequests: {
    id: string;
    subjectName: string;
    studentCode: string;
    studentName: string;
    proposedScore: number;
    reason: string;
    status: string;
    createdAt: string;
  }[];
  restrictionAppeals: {
    id: string;
    restrictionId: string;
    username: string;
    fullName: string;
    restrictionReason: string;
    appealText: string;
    outcome: string;
    decisionNotes?: string | null;
    createdAt: string;
  }[];
  disciplinaryCases: {
    id: string;
    studentCode: string;
    studentName: string;
    severity: string;
    status: string;
    summary: string;
    createdAt: string;
  }[];
}

export interface DirectorAppointmentsWorkbench {
  appointments: {
    id: string;
    employeeId: string;
    employeeCode: string;
    employeeName: string;
    appointmentType: string;
    departmentId?: string | null;
    departmentName?: string | null;
    gradeId?: string | null;
    gradeName?: string | null;
    startDate: string;
    endDate: string;
    status: string;
  }[];
  employees: { id: string; employeeCode: string; fullName: string; jobTitle?: string }[];
  departments: { id: string; code: string; name: string }[];
  grades: { id: string; gradeNumber: number; name: string }[];
}

function getDirectorSlices(pathname: string | null): string[] {
  if (!pathname) {
    return ['overview', 'analytics', 'appeals', 'appointments', 'curriculum', 'faculty', 'circulars', 'requests', 'profile'];
  }
  if (pathname.startsWith('/director/analytics')) return ['analytics'];
  if (pathname.startsWith('/director/appeals')) return ['appeals'];
  if (pathname.startsWith('/director/appointments')) return ['appointments'];
  if (pathname.startsWith('/director/curriculum')) return ['curriculum'];
  if (pathname.startsWith('/director/faculty')) return ['faculty'];
  if (pathname.startsWith('/director/circulars')) return ['circulars'];
  if (pathname.startsWith('/director/requests')) return ['requests'];
  if (pathname.startsWith('/director/profile')) return ['profile'];
  // Fee & refund approvals load their own data from the billing API.
  if (pathname.startsWith('/director/marks') || pathname.startsWith('/director/fees') || pathname.startsWith('/director/refunds')) return ['profile'];
  return ['overview'];
}

function useDirectorStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const first = useFirstAnswer<DirectorOverviewData>('/api/v1/director/overview');
  const [loading, setLoading] = useState(!first);
  const [error, setError] = useState<string | null>(null);
  const loadedSlicesRef = useRef<Set<string>>(new Set());
  /** Slices whose data has been shown before (kept across refreshes; see `blocking` in refresh). */
  const seenSlicesRef = useRef<Set<string>>(new Set(first ? ['overview'] : []));
  const blockingLoadsRef = useRef(0);

  const [overview, setOverview] = useState<DirectorOverviewData | null>(first ?? null);
  const [analytics, setAnalytics] = useState<{
    overview: any;
    gradeDistribution: { gradeId: string; gradeName: string; gradeNumber: number; enrolledCount: number; promotedCount?: number; notPromotedCount?: number; undecidedCount?: number }[];
    departmentMetrics: { departmentId: string; code: string; name: string; subjectsCount: number; assignedFacultyCount: number }[];
  } | null>(null);
  const [appeals, setAppeals] = useState<DirectorAppealsData>({
    hiringDocket: [],
    correctionRequests: [],
    restrictionAppeals: [],
    disciplinaryCases: [],
  });
  const [appointmentsWorkbench, setAppointmentsWorkbench] = useState<DirectorAppointmentsWorkbench>({
    appointments: [],
    employees: [],
    departments: [],
    grades: [],
  });
  /** Until the school's own policy is here, the form shows defaults that must not be saved over it. */
  const [curriculumLoaded, setCurriculumLoaded] = useState(false);
  const [curriculum, setCurriculum] = useState<{
    academicYears: { id: string; code: string; name: string; isCurrent: boolean }[];
    grades: { id: string; name: string }[];
    departments: { id: string; name: string }[];
    policies: {
      passingScorePercentage: number;
      absenceWarningPercent: number;
      absenceCriticalPercent: number;
      supplementaryPolicy?: {
        configured: boolean;
        passingMark: number;
        maxAttempts: number;
        maxFailedSubjectsAllowed: number;
        scoreCalculationRule: 'REPLACE_ANNUAL' | 'AVERAGE_WITH_ORIGINAL';
        notes: string;
        configuredAt: string | null;
        configuredByUserId: string | null;
      };
    };
    curricula: {
      id: string;
      academicYearName: string;
      gradeName: string;
      streamName: string;
      departmentName: string;
      subjectCode: string;
      subjectName: string;
      weeklyPeriods: number;
      passingMark: number;
    }[];
  }>({
    academicYears: [],
    grades: [],
    departments: [],
    policies: {
      passingScorePercentage: 50,
      absenceWarningPercent: 15,
      absenceCriticalPercent: 20,
      supplementaryPolicy: {
        configured: false,
        passingMark: 50,
        maxAttempts: 1,
        maxFailedSubjectsAllowed: 3,
        scoreCalculationRule: 'REPLACE_ANNUAL',
        notes: '',
        configuredAt: null,
        configuredByUserId: null,
      },
    },
    curricula: [],
  });
  const [facultyState, setFacultyState] = useState<{
    employees: any[];
    contractSummary: { monthlyPayrollEtb: number; permanentCount: number; fixedTermCount: number; totalActiveContracts: number };
    departments: { id: string; name: string }[];
  }>({
    employees: [],
    contractSummary: { monthlyPayrollEtb: 0, permanentCount: 0, fixedTermCount: 0, totalActiveContracts: 0 },
    departments: [],
  });
  const [circulars, setCirculars] = useState<
    { id: string; title: string; bodySanitized: string; audienceScope: string; gradeName?: string | null; sms?: 'Chosen' | 'Emergency' | null; status: string; publishedAt: string | null; createdAt: string }[]
  >([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [profile, setProfile] = useState<{
    fullName: string;
    email: string;
    phone: string;
    staffId: string;
    roleTitle: string;
    department: string;
    officeLocation: string;
    hireDate?: string | null;
  } | null>(null);

  const refresh = useCallback(
    async (force = false, quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return;
      if (force) {
        for (const slice of loadedSlicesRef.current) seenSlicesRef.current.add(slice);
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/director/');
      }
      const needed = getDirectorSlices(prefetchPath ?? pathname).filter(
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
              cachedSectionJson<DirectorOverviewData>('/api/v1/director/overview', { force }).then(
                ({ ok, data, error: errMsg }) => {
                  if (!ok || !data) {
                    failedSections.push('Executive overview');
                    showError(errMsg || 'Unable to load School Director console.');
                  } else {
                    setOverview(data);
                    loadedSlicesRef.current.add('overview');
                  }
                },
              ),
            );
          } else if (slice === 'analytics') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/director/analytics', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Analytics');
                else {
                  setAnalytics(data);
                  loadedSlicesRef.current.add('analytics');
                }
              }),
            );
          } else if (slice === 'appeals') {
            jobs.push(
              cachedSectionJson<DirectorAppealsData>('/api/v1/director/appeals', { force }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Appeals');
                  else {
                    setAppeals(data);
                    loadedSlicesRef.current.add('appeals');
                  }
                },
              ),
            );
          } else if (slice === 'appointments') {
            jobs.push(
              cachedSectionJson<DirectorAppointmentsWorkbench>('/api/v1/director/appointments', {
                force,
              }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Appointments');
                else {
                  setAppointmentsWorkbench(data);
                  loadedSlicesRef.current.add('appointments');
                }
              }),
            );
          } else if (slice === 'curriculum') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/director/curriculum', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Curriculum');
                else {
                  setCurriculum(data);
                  loadedSlicesRef.current.add('curriculum');
                  setCurriculumLoaded(true);
                }
              }),
            );
          } else if (slice === 'faculty') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/director/faculty', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Faculty');
                else {
                  setFacultyState(data);
                  loadedSlicesRef.current.add('faculty');
                }
              }),
            );
          } else if (slice === 'circulars') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/director/circulars', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Circulars');
                else {
                  if (Array.isArray(data)) setCirculars(data);
                  loadedSlicesRef.current.add('circulars');
                }
              }),
            );
          } else if (slice === 'requests') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/director/requests', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Requests');
                else {
                  if (Array.isArray(data)) setRequests(data);
                  loadedSlicesRef.current.add('requests');
                }
              }),
            );
          } else if (slice === 'profile') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/director/profile', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Profile');
                else {
                  setProfile(data);
                  loadedSlicesRef.current.add('profile');
                }
              }),
            );
          }
        }
        await Promise.all(jobs);
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Unable to synchronize Director console.');
      } finally {
        if (!prefetchPath) announceDataLoad({ source: 'director', failedSections });
        if (blocking) blockingLoadsRef.current -= 1;
        if (blocking && blockingLoadsRef.current === 0) setLoading(false);
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('director', () => void refresh(true));
  }, [refresh, enabled]);

  const sendJson = useCallback(
    async (url: string, body: unknown = {}, method: 'POST' | 'PUT' = 'POST') => {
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

  return {
    loading,
    error,
    refresh,
    overview,
    analytics,
    appeals,
    appointmentsWorkbench,
    curriculum,
    curriculumLoaded,
    facultyState,
    circulars,
    requests,
    profile,
    decideHiring: (applicationId: string, decision: 'Approved' | 'Rejected', reason?: string) =>
      sendJson(`/api/v1/director/appeals/hiring/${applicationId}`, { decision, reason }),
    decideCorrection: (requestId: string, decision: 'Approved' | 'Rejected', reviewReason?: string) =>
      sendJson(`/api/v1/director/appeals/corrections/${requestId}`, { decision, reviewReason }),
    publishCorrection: (requestId: string) =>
      sendJson(`/api/v1/director/appeals/corrections/${requestId}/publish`, {}),
    decideRestrictionAppeal: (reviewId: string, outcome: 'Upheld' | 'Restored', decisionNotes?: string) =>
      sendJson(`/api/v1/director/appeals/restrictions/${reviewId}`, { outcome, decisionNotes }),
    transitionDisciplinary: (caseId: string, newStatus: string, notes?: string) =>
      sendJson(`/api/v1/director/appeals/disciplinary/${caseId}`, { newStatus, notes }),
    createAppointment: (payload: {
      employeeId: string;
      appointmentType: 'DepartmentHead' | 'HeadOfGrade';
      departmentId?: string;
      gradeId?: string;
      startDate: string;
      endDate: string;
      activateImmediately?: boolean;
    }) => sendJson('/api/v1/director/appointments', payload),
    activateAppointment: (appointmentId: string) =>
      sendJson(`/api/v1/director/appointments/${appointmentId}/activate`, {}),
    endAppointment: (appointmentId: string, reason: string) =>
      sendJson(`/api/v1/director/appointments/${appointmentId}/end`, { reason }),
    updateAcademicPolicies: (payload: {
      passingScorePercentage?: number;
      absenceWarningPercent?: number;
      absenceCriticalPercent?: number;
      supplementaryPolicy?: {
        configured?: boolean;
        passingMark?: number;
        maxAttempts?: number;
        maxFailedSubjectsAllowed?: number;
        scoreCalculationRule?: 'REPLACE_ANNUAL' | 'AVERAGE_WITH_ORIGINAL';
        notes?: string;
      };
    }) => sendJson('/api/v1/director/curriculum', payload, 'PUT'),
    createCircular: (payload: {
      title: string;
      body: string;
      audienceScope: string;
      gradeId?: string;
      publishImmediately?: boolean;
      sms?: { mode: 'Chosen' | 'Emergency'; text: string };
    }) => sendJson('/api/v1/director/circulars', payload),
    publishCircular: (id: string) => sendJson(`/api/v1/director/circulars/${id}/publish`, {}),
    withdrawCircular: (id: string) => sendJson(`/api/v1/director/circulars/${id}/withdraw`, {}),
    handleRequest: (
      id: string,
      payload: { action: 'assign' | 'comment' | 'resolve' | 'close'; message?: string },
    ) => sendJson(`/api/v1/director/requests/${id}`, payload),
    updateProfileContact: (phone: string, officeLocation: string) =>
      sendJson('/api/v1/director/profile', { phone, officeLocation }, 'PUT'),
  };
}

// One store per role section (mounted by the role's layout); see shared-role-store.tsx.
const sharedDirectorStore = createSharedRoleStore(useDirectorStoreState, (store) => void store.refresh(true, true), {
  domains: ['director', 'hr', 'notifications', 'admissions', 'results'],
  refresh: (store) => void store.refresh(true, true),
}, '/director');
export const DirectorStoreProvider = sharedDirectorStore.Provider;
export const useDirectorStore = sharedDirectorStore.useStore;
