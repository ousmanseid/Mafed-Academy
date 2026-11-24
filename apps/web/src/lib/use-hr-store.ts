'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useCallback } from 'react';
import {
  HrOfficerProfile,
  EmployeeRecord,
  JobVacancyItem,
  CandidateApplication,
  LeaveRequestItem,
  CredentialAuditItem,
  HrMetrics,
} from './hr-data';

const STORAGE_PREFIX = 'mafed_hr_';

const EMPTY_HR_OFFICER_PROFILE: HrOfficerProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  tenureStartYear: '',
  department: '',
  authorityStatement: '',
};

const EMPTY_HR_METRICS: HrMetrics = {
  totalStaffCount: 0,
  fullTimeCount: 0,
  contractCount: 0,
  activeVacanciesCount: 0,
  pendingLeavesCount: 0,
  pendingDirectorHiringCount: 0,
  facultyRetentionPct: 0,
  monthlyPayrollEtb: 0,
};

function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setStored<T>(key: string, val: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(val));
  } catch {
    // quota fallback
  }
}

export function useHrStore() {
  const [profile, setProfileState] = useState<HrOfficerProfile>(() =>
    getStored('profile', EMPTY_HR_OFFICER_PROFILE)
  );

  const [employees, setEmployeesState] = useState<EmployeeRecord[]>(() =>
    getStored<EmployeeRecord[]>('employees', [])
  );

  const [vacancies, setVacanciesState] = useState<JobVacancyItem[]>(() =>
    getStored<JobVacancyItem[]>('vacancies', [])
  );

  const [candidates, setCandidatesState] = useState<CandidateApplication[]>(() =>
    getStored<CandidateApplication[]>('candidates', [])
  );

  const [leaves, setLeavesState] = useState<LeaveRequestItem[]>(() =>
    getStored<LeaveRequestItem[]>('leaves', [])
  );

  const [credentials, setCredentialsState] = useState<CredentialAuditItem[]>(() =>
    getStored<CredentialAuditItem[]>('credentials', [])
  );

  const [metrics, setMetricsState] = useState<HrMetrics>(() =>
    getStored('metrics', EMPTY_HR_METRICS)
  );

  const setLeaves = useCallback(
    (updater: (prev: LeaveRequestItem[]) => LeaveRequestItem[]) => {
      setLeavesState((prev) => {
        const next = updater(prev);
        setStored('leaves', next);
        return next;
      });
    },
    []
  );

  const setEmployees = useCallback(
    (updater: (prev: EmployeeRecord[]) => EmployeeRecord[]) => {
      setEmployeesState((prev) => {
        const next = updater(prev);
        setStored('employees', next);
        return next;
      });
    },
    []
  );

  const setCandidates = useCallback(
    (updater: (prev: CandidateApplication[]) => CandidateApplication[]) => {
      setCandidatesState((prev) => {
        const next = updater(prev);
        setStored('candidates', next);
        return next;
      });
    },
    []
  );

  const setVacancies = useCallback(
    (updater: (prev: JobVacancyItem[]) => JobVacancyItem[]) => {
      setVacanciesState((prev) => {
        const next = updater(prev);
        setStored('vacancies', next);
        return next;
      });
    },
    []
  );

  const setCredentials = useCallback(
    (updater: (prev: CredentialAuditItem[]) => CredentialAuditItem[]) => {
      setCredentialsState((prev) => {
        const next = updater(prev);
        setStored('credentials', next);
        return next;
      });
    },
    []
  );

  // 1. UC-39 & WF-07: Leave Administration
  const approveLeaveRequest = useCallback(
    (leaveId: string) => {
      const today = new Date().toISOString().split('T')[0]!;
      setLeaves((prev) =>
        prev.map((l) =>
          l.id === leaveId || l.leaveRef === leaveId
            ? {
                ...l,
                status: 'APPROVED',
                decisionDate: today,
                decidedBy: profile.fullName,
              }
            : l
        )
      );
    },
    [profile.fullName, setLeaves]
  );

  const rejectLeaveRequest = useCallback(
    (leaveId: string, reason?: string) => {
      const today = new Date().toISOString().split('T')[0]!;
      setLeaves((prev) =>
        prev.map((l) =>
          l.id === leaveId || l.leaveRef === leaveId
            ? {
                ...l,
                status: 'REJECTED',
                reason: reason || l.reason,
                decisionDate: today,
                decidedBy: profile.fullName,
              }
            : l
        )
      );
    },
    [profile.fullName, setLeaves]
  );

  // 2. UC-17, UC-40 & BR-021: Submit Candidate for Director Hiring Approval
  const submitCandidateToDirector = useCallback(
    (candidateId: string) => {
      setCandidates((prev) =>
        prev.map((c) =>
          c.id === candidateId || c.applicationCode === candidateId
            ? {
                ...c,
                status: 'SelectedForDirector',
                directorApprovalStatus: 'PENDING',
              }
            : c
        )
      );
    },
    [setCandidates]
  );

  // 3. P-1 & MOD-11: Create / Onboard Employee Master Record
  const createEmployee = useCallback(
    (newEmp: Omit<EmployeeRecord, 'id' | 'employeeCode'>) => {
      const randNum = Math.floor(Math.random() * 9000) + 1000;
      const empCode = `EMP-2026-${String(randNum).padStart(4, '0')}`;
      const created: EmployeeRecord = {
        id: `emp-${Date.now()}`,
        employeeCode: empCode,
        ...newEmp,
      };

      setEmployees((prev) => [created, ...prev]);
      return created;
    },
    [setEmployees]
  );

  // 4. Update Employee Record
  const updateEmployee = useCallback(
    (empId: string, updates: Partial<EmployeeRecord>) => {
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.id === empId || emp.employeeCode === empId ? { ...emp, ...updates } : emp
        )
      );
    },
    [setEmployees]
  );

  // 5. Credential Verification Audit
  const verifyCredential = useCallback(
    (credId: string) => {
      const today = new Date().toISOString().split('T')[0]!;
      setCredentials((prev) =>
        prev.map((c) =>
          c.id === credId
            ? { ...c, status: 'Verified', moeEquivalenceCertified: true, verifiedDate: today }
            : c
        )
      );
    },
    [setCredentials]
  );

  // 6. Vacancies Management
  const publishVacancy = useCallback(
    (newVac: Omit<JobVacancyItem, 'id' | 'vacancyCode' | 'status' | 'applicantsCount' | 'postedDate'>) => {
      const vacSeq = Math.floor(Math.random() * 800) + 10;
      const vacCode = `VAC-2026-0${vacSeq}`;
      const today = new Date().toISOString().split('T')[0]!;

      const created: JobVacancyItem = {
        id: `vac-${Date.now()}`,
        vacancyCode: vacCode,
        status: 'Open',
        applicantsCount: 0,
        postedDate: today,
        ...newVac,
      };

      setVacancies((prev) => [created, ...prev]);
      return created;
    },
    [setVacancies]
  );

  const closeVacancy = useCallback(
    (vacancyId: string) => {
      setVacancies((prev) =>
        prev.map((v) =>
          v.id === vacancyId || v.vacancyCode === vacancyId ? { ...v, status: 'Closed' } : v
        )
      );
    },
    [setVacancies]
  );

  // 7. Update HR Officer Profile
  const updateProfile = useCallback(
    (phone: string, officeLocation: string) => {
      setProfileState((prev) => {
        const next = { ...prev, phone, officeLocation };
        setStored('profile', next);
        return next;
      });
    },
    []
  );

  return {
    profile,
    employees,
    vacancies,
    candidates,
    leaves,
    credentials,
    metrics,
    approveLeaveRequest,
    rejectLeaveRequest,
    submitCandidateToDirector,
    createEmployee,
    updateEmployee,
    verifyCredential,
    publishVacancy,
    closeVacancy,
    updateProfile,
  };
}
