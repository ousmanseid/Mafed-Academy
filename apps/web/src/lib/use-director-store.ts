'use client';

import { useState, useEffect, useCallback } from 'react';
import { extractApiError } from './api-error';
import { createSectionLoader, onDataRetry } from './section-loader';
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

function useDirectorStoreState(enabled = true) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<DirectorOverviewData | null>(null);
  const [analytics, setAnalytics] = useState<{
    overview: any;
    gradeDistribution: { gradeId: string; gradeName: string; gradeNumber: number; enrolledCount: number }[];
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
  const [curriculum, setCurriculum] = useState<{
    academicYears: { id: string; code: string; name: string; isCurrent: boolean }[];
    grades: { id: string; name: string }[];
    departments: { id: string; name: string }[];
    policies: {
      passingScorePercentage: number;
      absenceWarningPercent: number;
      absenceCriticalPercent: number;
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
    policies: { passingScorePercentage: 50, absenceWarningPercent: 15, absenceCriticalPercent: 20 },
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
    { id: string; title: string; bodySanitized: string; audienceScope: string; status: string; publishedAt: string | null; createdAt: string }[]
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

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sections = createSectionLoader('director');
    try {
      const [ovRes, anaRes, appRes, aptRes, curRes, facRes, cirRes, reqRes, profRes] =
        await Promise.all([
          sections.fetch('/api/v1/director/overview', 'Executive overview'),
          sections.fetch('/api/v1/director/analytics', 'Analytics'),
          sections.fetch('/api/v1/director/appeals', 'Appeals'),
          sections.fetch('/api/v1/director/appointments', 'Appointments'),
          sections.fetch('/api/v1/director/curriculum', 'Curriculum'),
          sections.fetch('/api/v1/director/faculty', 'Faculty'),
          sections.fetch('/api/v1/director/circulars', 'Circulars'),
          sections.fetch('/api/v1/director/requests', 'Requests'),
          sections.fetch('/api/v1/director/profile', 'Profile'),
        ]);

      if (!ovRes.ok) {
        setError(await extractApiError(ovRes, 'Unable to load School Director console.'));
      } else {
        setOverview(await ovRes.json());
      }

      if (anaRes.ok) setAnalytics(await anaRes.json());
      if (appRes.ok) setAppeals(await appRes.json());
      if (aptRes.ok) setAppointmentsWorkbench(await aptRes.json());
      if (curRes.ok) setCurriculum(await curRes.json());
      if (facRes.ok) setFacultyState(await facRes.json());
      if (cirRes.ok) {
        const d = await cirRes.json();
        if (Array.isArray(d)) setCirculars(d);
      }
      if (reqRes.ok) {
        const d = await reqRes.json();
        if (Array.isArray(d)) setRequests(d);
      }
      if (profRes.ok) setProfile(await profRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to synchronize Director console.');
    } finally {
      await sections.report();
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return onDataRetry('director', () => void refresh());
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
      await refresh();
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
    }) => sendJson('/api/v1/director/curriculum', payload, 'PUT'),
    createCircular: (payload: {
      title: string;
      body: string;
      audienceScope: string;
      publishImmediately?: boolean;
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
const sharedDirectorStore = createSharedRoleStore(useDirectorStoreState, (store) => void store.refresh());
export const DirectorStoreProvider = sharedDirectorStore.Provider;
export const useDirectorStore = sharedDirectorStore.useStore;
