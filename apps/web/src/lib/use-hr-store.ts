'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  HrOfficerProfile,
  EmployeeRecord,
  JobVacancyItem,
  CandidateApplication,
  LeaveRequestItem,
  CredentialAuditItem,
  HrMetrics,
  INITIAL_HR_OFFICER_PROFILE,
  INITIAL_HR_METRICS,
} from './hr-data';
import { extractApiError } from './api-error';

export interface DepartmentOption {
  id: string;
  code: string;
  name: string;
}

export interface HrContractRecord {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  jobTitle: string;
  versionNo: number;
  contractType: string;
  startDate: string;
  endDate?: string | null;
  salaryEtb: number;
  status: string;
  hireDate: string;
}

export interface HrCandidateRecord extends Omit<CandidateApplication, 'status'> {
  status: CandidateApplication['status'] | 'Offered';
  vacancyId?: string;
  latestInterviewId?: string | null;
  decisionReason?: string | null;
  decidedAt?: string | null;
  department?: string;
}

export interface HrLeaveRecord extends LeaveRequestItem {
  employeeId?: string;
  substituteEmployeeId?: string | null;
  decisionReason?: string | null;
}

export interface HrCredentialRecord extends CredentialAuditItem {
  employeeId: string;
  documentFileId?: string | null;
  downloadUrl?: string | null;
}

export function useHrStore() {
  const [profile, setProfile] = useState<HrOfficerProfile>(INITIAL_HR_OFFICER_PROFILE);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [vacancies, setVacancies] = useState<JobVacancyItem[]>([]);
  const [candidates, setCandidates] = useState<HrCandidateRecord[]>([]);
  const [hiringDocket, setHiringDocket] = useState<HrCandidateRecord[]>([]);
  const [leaves, setLeaves] = useState<HrLeaveRecord[]>([]);
  const [credentials, setCredentials] = useState<HrCredentialRecord[]>([]);
  const [contracts, setContracts] = useState<HrContractRecord[]>([]);
  const [contractSummary, setContractSummary] = useState({
    monthlyPayrollEtb: 0,
    permanentCount: 0,
    fixedTermCount: 0,
    totalActiveContracts: 0,
  });
  const [metrics, setMetrics] = useState<HrMetrics>(INITIAL_HR_METRICS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        overviewRes,
        deptsRes,
        empRes,
        vacRes,
        candRes,
        docketRes,
        leaveRes,
        credRes,
        contractRes,
        profileRes,
      ] = await Promise.all([
        fetch('/api/v1/hr/overview', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/departments', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/employees', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/vacancies', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/candidates', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/hiring-docket', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/leaves', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/credentials', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/contracts', { cache: 'no-store', credentials: 'include' }),
        fetch('/api/v1/hr/profile', { cache: 'no-store', credentials: 'include' }),
      ]);

      if (overviewRes.ok) {
        const ov = await overviewRes.json();
        setMetrics(ov);
      }

      if (deptsRes.ok) {
        const depts = await deptsRes.json();
        if (Array.isArray(depts)) setDepartments(depts);
      }

      if (empRes.ok) {
        const rawEmps = await empRes.json();
        if (Array.isArray(rawEmps)) {
          setEmployees(
            rawEmps.map((e: any) => ({
              id: e.id,
              employeeCode: e.employeeCode,
              fullName: e.fullName || `${e.person?.firstName || ''} ${e.person?.lastName || ''}`.trim(),
              gender: (e.person?.gender?.toUpperCase() === 'FEMALE' ? 'FEMALE' : 'MALE') as 'MALE' | 'FEMALE',
              email: e.person?.primaryEmail || '',
              phone: e.person?.primaryPhone || '',
              nationalIdOrKebele: e.nationalIdOrKebele || 'On file',
              department: e.departmentName || 'Unassigned',
              roleTitle: e.jobTitle,
              employmentType:
                e.activeContract?.contractType === 'FixedTerm'
                  ? 'CONTRACT'
                  : e.activeContract?.contractType === 'Probation'
                    ? 'PART_TIME'
                    : 'FULL_TIME',
              hireDate: e.hireDate ? String(e.hireDate).split('T')[0]! : '',
              tenureYears: e.tenureYears ?? 0,
              salaryMonthlyEtb: Number(e.activeContract?.salaryEtb ?? 0),
              contractStatus:
                e.employmentStatus === 'Exited'
                  ? 'Terminated'
                  : e.employmentStatus === 'OnLeave'
                    ? 'Under Review'
                    : 'Active',
              credentialStatus: e.credentialStatus === 'Verified' ? 'Verified' : 'Pending Document',
              campusAllocation: e.campusAllocation || 'MAFED Academy Campus',
            })),
          );
        }
      }

      if (vacRes.ok) {
        const vacs = await vacRes.json();
        if (Array.isArray(vacs)) setVacancies(vacs);
      }

      if (candRes.ok) {
        const cData = await candRes.json();
        const apps = Array.isArray(cData?.applications) ? cData.applications : [];
        setCandidates(
          apps.map((a: any) => ({
            id: a.id,
            applicationCode: a.applicationCode,
            candidateName: a.candidateName,
            vacancyId: a.vacancyId,
            vacancyCode: a.vacancyCode,
            vacancyTitle: a.vacancyTitle,
            email: a.email,
            phone: a.phone,
            degree: a.degree,
            yearsExperience: 0,
            interviewScore: a.interviewScore,
            latestInterviewId: a.latestInterviewId,
            status: a.status,
            directorApprovalStatus: a.directorApprovalStatus,
            rejectionReason: a.decisionReason || undefined,
            submittedAt: a.submittedAt ? String(a.submittedAt).split('T')[0]! : '',
          })),
        );
      }

      if (docketRes.ok) {
        const docket = await docketRes.json();
        if (Array.isArray(docket)) setHiringDocket(docket);
      }

      if (leaveRes.ok) {
        const lData = await leaveRes.json();
        if (Array.isArray(lData?.leaves)) {
          setLeaves(
            lData.leaves.map((l: any) => ({
              id: l.id,
              leaveRef: l.leaveRef,
              employeeId: l.employeeId,
              employeeName: l.employeeName,
              employeeCode: l.employeeCode,
              department: l.department,
              leaveType: String(l.leaveType || 'ANNUAL').toUpperCase() as any,
              startDate: l.startDate,
              endDate: l.endDate,
              daysCount: l.daysCount,
              status:
                l.status === 'Approved'
                  ? 'APPROVED'
                  : l.status === 'Rejected'
                    ? 'REJECTED'
                    : 'PENDING',
              reason: l.reason,
              substituteEmployeeId: l.substituteEmployeeId,
              substituteTeacher: l.substituteTeacher || undefined,
              decisionReason: l.decisionReason,
              decisionDate: l.reviewedAt || undefined,
            })),
          );
        }
      }

      if (credRes.ok) {
        const creds = await credRes.json();
        if (Array.isArray(creds)) setCredentials(creds);
      }

      if (contractRes.ok) {
        const ctrs = await contractRes.json();
        if (Array.isArray(ctrs?.contracts)) {
          setContracts(ctrs.contracts);
          if (ctrs.summary) setContractSummary(ctrs.summary);
        }
      }

      if (profileRes.ok) {
        const prof = await profileRes.json();
        setProfile({
          id: prof.id,
          fullName: prof.fullName || '',
          staffId: prof.staffId || prof.username || '',
          roleTitle: prof.roleTitle || 'Human Resources Officer',
          email: prof.email || '',
          phone: prof.phone || '',
          officeLocation: prof.officeLocation || 'Administration Block',
          tenureStartYear: prof.hireDate ? String(new Date(prof.hireDate).getFullYear()) : '',
          department: prof.department || 'Human Resources',
          authorityStatement:
            'Authoritative staff lifecycle, contracts, leaves, and pedagogical compliance governance (ACT-06).',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to synchronize HR records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const postJson = useCallback(
    async (url: string, body: unknown, method: 'POST' | 'PUT' = 'POST') => {
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(await extractApiError(res, 'Operation failed.'));
      }
      const data = await res.json();
      await refresh();
      return data;
    },
    [refresh],
  );

  const uploadDocument = useCallback(async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/v1/hr/documents/upload', {
      method: 'POST',
      credentials: 'include',
      body: fd,
    });
    if (!res.ok) {
      throw new Error(await extractApiError(res, 'Document upload failed security screening.'));
    }
    return await res.json();
  }, []);

  const createEmployee = useCallback(
    async (payload: {
      fullName: string;
      gender: 'MALE' | 'FEMALE';
      email: string;
      phone: string;
      nationalIdOrKebele: string;
      departmentId: string;
      jobTitle: string;
      employmentType: 'Permanent' | 'FixedTerm' | 'Probation';
      salaryEtb: number;
      campusAllocation: string;
      hireDate: string;
    }) => postJson('/api/v1/hr/employees', payload),
    [postJson],
  );

  const issueContract = useCallback(
    async (payload: {
      employeeId: string;
      contractType: 'Permanent' | 'FixedTerm' | 'Probation';
      startDate: string;
      endDate?: string;
      salaryEtb: number;
    }) => postJson('/api/v1/hr/contracts', payload),
    [postJson],
  );

  const publishVacancy = useCallback(
    async (payload: {
      title: string;
      departmentId: string;
      openPositions: number;
      qualificationRequired: string;
      deadlineDate: string;
    }) => postJson('/api/v1/hr/vacancies', payload),
    [postJson],
  );

  const closeVacancy = useCallback(
    async (vacancyId: string) => postJson(`/api/v1/hr/vacancies/${vacancyId}/close`, {}),
    [postJson],
  );

  const registerCandidate = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      phone: string;
      qualifications: string;
      vacancyId: string;
      cvFile: File;
    }) => {
      const uploaded = await uploadDocument(payload.cvFile);
      return await postJson('/api/v1/hr/candidates', {
        type: 'candidate',
        fullName: payload.fullName,
        email: payload.email,
        phone: payload.phone,
        qualifications: payload.qualifications,
        vacancyId: payload.vacancyId,
        documentFileId: uploaded.documentFileId,
      });
    },
    [postJson, uploadDocument],
  );

  const shortlistCandidate = useCallback(
    async (appId: string) => postJson(`/api/v1/hr/applications/${appId}/shortlist`, {}),
    [postJson],
  );

  const scheduleInterview = useCallback(
    async (appId: string, scheduledAt: string) =>
      postJson(`/api/v1/hr/applications/${appId}/interviews`, { scheduledAt }),
    [postJson],
  );

  const recordEvaluation = useCallback(
    async (interviewId: string, score: number, recommendation: string, notes: string) =>
      postJson(`/api/v1/hr/interviews/${interviewId}/evaluations`, {
        score,
        recommendation,
        notes,
      }),
    [postJson],
  );

  const submitCandidateToDirector = useCallback(
    async (appId: string) => postJson(`/api/v1/hr/applications/${appId}/submit-director`, {}),
    [postJson],
  );

  const approveLeaveRequest = useCallback(
    async (leaveId: string, substituteEmployeeId?: string) =>
      postJson(`/api/v1/hr/leaves/${leaveId}/decision`, {
        decision: 'Approved',
        substituteEmployeeId,
      }),
    [postJson],
  );

  const rejectLeaveRequest = useCallback(
    async (leaveId: string, reason: string) =>
      postJson(`/api/v1/hr/leaves/${leaveId}/decision`, {
        decision: 'Rejected',
        reason,
      }),
    [postJson],
  );

  const createLeaveRequest = useCallback(
    async (payload: {
      employeeId: string;
      leaveType: string;
      startDate: string;
      endDate: string;
      reason: string;
      substituteEmployeeId?: string;
    }) => postJson('/api/v1/hr/leaves', payload),
    [postJson],
  );

  const createCredential = useCallback(
    async (payload: {
      employeeId: string;
      qualificationName: string;
      institutionName: string;
      graduationYear: number;
      moeEquivalenceCertified?: boolean;
      certificateFile?: File | null;
    }) => {
      let documentFileId: string | undefined;
      if (payload.certificateFile) {
        const uploaded = await uploadDocument(payload.certificateFile);
        documentFileId = uploaded.documentFileId;
      }
      return await postJson('/api/v1/hr/credentials', {
        employeeId: payload.employeeId,
        qualificationName: payload.qualificationName,
        institutionName: payload.institutionName,
        graduationYear: payload.graduationYear,
        moeEquivalenceCertified: payload.moeEquivalenceCertified,
        documentFileId,
      });
    },
    [postJson, uploadDocument],
  );

  const verifyCredential = useCallback(
    async (credId: string, moeEquivalenceCertified = true) =>
      postJson(`/api/v1/hr/credentials/${credId}/verify`, {
        status: 'Verified',
        moeEquivalenceCertified,
      }),
    [postJson],
  );

  const updateProfile = useCallback(
    async (phone: string, officeLocation: string) =>
      postJson('/api/v1/hr/profile', { phone, officeLocation }, 'PUT'),
    [postJson],
  );

  return {
    loading,
    error,
    refresh,
    profile,
    departments,
    employees,
    vacancies,
    candidates,
    hiringDocket,
    leaves,
    credentials,
    contracts,
    contractSummary,
    metrics,
    approveLeaveRequest,
    rejectLeaveRequest,
    createLeaveRequest,
    registerCandidate,
    shortlistCandidate,
    scheduleInterview,
    recordEvaluation,
    submitCandidateToDirector,
    createEmployee,
    issueContract,
    createCredential,
    verifyCredential,
    publishVacancy,
    closeVacancy,
    updateProfile,
  };
}
