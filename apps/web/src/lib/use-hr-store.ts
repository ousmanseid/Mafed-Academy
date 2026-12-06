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
import { createSectionLoader, onDataRetry } from './section-loader';
import { createSharedRoleStore } from './shared-role-store';

export interface DepartmentOption {
  id: string;
  code: string;
  name: string;
}

export interface SubjectOption {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  departmentName: string;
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

export interface RecruitmentAttachmentItem {
  documentFileId: string;
  label: string;
  originalFilename: string;
  mimeType: string;
  downloadUrl: string;
}

export interface RecruitmentHistoryItem {
  id: string;
  fromStatus?: string | null;
  toStatus: string;
  changedByUserId?: string | null;
  changedByName?: string | null;
  changedByEmail?: string | null;
  changedByActorCode?: string | null;
  comment?: string | null;
  createdAt: string;
}

export interface RecruitmentEmailLogItem {
  id: string;
  recipientEmail: string;
  recipientType: 'Applicant' | 'HR' | string;
  senderEmail?: string | null;
  replyToEmail?: string | null;
  subject: string;
  bodyPreview?: string | null;
  templateType: string;
  stageAtDispatch?: string | null;
  deliveryStatus: string;
  providerMessageId?: string | null;
  errorMessage?: string | null;
  triggeredByName?: string | null;
  createdAt: string;
}

export interface HrCandidateRecord extends Omit<CandidateApplication, 'status'> {
  status: CandidateApplication['status'] | 'Offered';
  rawStatus?: string;
  vacancyId?: string;
  departmentId?: string;
  teachingMajor?: string | null;
  experienceYears?: number;
  personalSummary?: string | null;
  qualificationsVerified?: boolean;
  internalNotes?: string | null;
  hrContactEmail?: string;
  submittedAtIso?: string;
  lastUpdatedAt?: string;
  attachments?: RecruitmentAttachmentItem[];
  emailLogs?: RecruitmentEmailLogItem[];
  latestInterviewId?: string | null;
  latestInterview?: {
    id: string;
    scheduledAt: string;
    locationOrLink?: string | null;
    interviewNotes?: string | null;
    outcomeSummary?: string | null;
    status: string;
    evaluations?: Array<{
      id: string;
      score: number;
      recommendation: string;
      notes?: string | null;
    }>;
  } | null;
  offer?: {
    salaryEtb?: number | null;
    contractType?: string | null;
    startDate?: string | null;
    issuedAt?: string | null;
    expiresAt?: string | null;
    respondedAt?: string | null;
    responseNote?: string | null;
  } | null;
  hiredEmployeeId?: string | null;
  hiredEmployeeCode?: string | null;
  statusHistory?: RecruitmentHistoryItem[];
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

function useHrStoreState(enabled = true) {
  const [profile, setProfile] = useState<HrOfficerProfile>(INITIAL_HR_OFFICER_PROFILE);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);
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
    const sections = createSectionLoader('hr');
    try {
      const [
        overviewRes,
        deptsRes,
        subjRes,
        empRes,
        vacRes,
        candRes,
        docketRes,
        leaveRes,
        credRes,
        contractRes,
        profileRes,
      ] = await Promise.all([
        sections.fetch('/api/v1/hr/overview', 'Overview'),
        sections.fetch('/api/v1/hr/departments', 'Departments'),
        sections.fetch('/api/v1/hr/subjects', 'Subjects'),
        sections.fetch('/api/v1/hr/employees', 'Employees'),
        sections.fetch('/api/v1/hr/vacancies', 'Vacancies'),
        sections.fetch('/api/v1/hr/candidates', 'Candidates'),
        sections.fetch('/api/v1/hr/hiring-docket', 'Hiring docket'),
        sections.fetch('/api/v1/hr/leaves', 'Leaves'),
        sections.fetch('/api/v1/hr/credentials', 'Credentials'),
        sections.fetch('/api/v1/hr/contracts', 'Contracts'),
        sections.fetch('/api/v1/hr/profile', 'Profile'),
      ]);

      if (overviewRes.ok) {
        const ov = await overviewRes.json();
        setMetrics(ov);
      }

      if (deptsRes.ok) {
        const depts = await deptsRes.json();
        if (Array.isArray(depts)) setDepartments(depts);
      }

      if (subjRes.ok) {
        const subjs = await subjRes.json();
        if (Array.isArray(subjs)) setSubjects(subjs);
      }

      if (empRes.ok) {
        const rawEmps = await empRes.json();
        if (Array.isArray(rawEmps)) {
          setEmployees(
            rawEmps.map((e: any) => ({
              id: e.id,
              employeeCode: e.employeeCode,
              fullName:
                e.fullName || `${e.person?.firstName || ''} ${e.person?.lastName || ''}`.trim(),
              firstName: e.person?.firstName || '',
              lastName: e.person?.lastName || '',
              gender: (e.person?.gender?.toUpperCase() === 'FEMALE' ? 'FEMALE' : 'MALE') as
                | 'MALE'
                | 'FEMALE',
              email: e.person?.primaryEmail || '',
              phone: e.person?.primaryPhone || '',
              nationalIdOrKebele: e.nationalIdOrKebele || 'On file',
              department: e.departmentName || 'Unassigned',
              departmentId: e.departmentId || null,
              roleTitle: e.jobTitle,
              employmentStatus: e.employmentStatus || 'Active',
              employmentType:
                e.activeContract?.contractType === 'FixedTerm'
                  ? 'CONTRACT'
                  : e.activeContract?.contractType === 'Probation'
                    ? 'PART_TIME'
                    : 'FULL_TIME',
              registrationSource: e.registrationSource || 'DirectHR',
              teachingMajor: e.teachingMajor || null,
              qualifiedSubjectIds: Array.isArray(e.qualifiedSubjectIds)
                ? e.qualifiedSubjectIds
                : [],
              hireDate: e.hireDate ? String(e.hireDate).split('T')[0]! : '',
              tenureYears: e.tenureYears ?? 0,
              salaryMonthlyEtb: Number(e.activeContract?.salaryEtb ?? 0),
              contractStatus:
                e.employmentStatus === 'Exited'
                  ? 'Terminated'
                  : e.employmentStatus === 'OnLeave'
                    ? 'Under Review'
                    : 'Active',
              credentialStatus:
                e.credentialStatus === 'Verified' ? 'Verified' : 'Pending Document',
              campusAllocation: e.campusAllocation || 'MAFED Academy Campus',
              accountStatus: e.accountStatus || null,
              username: e.username || null,
              roles: Array.isArray(e.roles) ? e.roles : [],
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
            ...a,
            yearsExperience: a.experienceYears ?? 0,
            rejectionReason: a.rejectionReason || a.decisionReason || undefined,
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
      await sections.report();
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    return onDataRetry('hr', () => void refresh());
  }, [refresh, enabled]);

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

  const getJson = useCallback(async (url: string) => {
    const res = await fetch(url, { cache: 'no-store', credentials: 'include' });
    if (!res.ok) {
      throw new Error(await extractApiError(res, 'Request failed.'));
    }
    return await res.json();
  }, []);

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

  const registerExistingTeacher = useCallback(
    async (payload: {
      firstName: string;
      middleName?: string;
      lastName: string;
      gender: 'MALE' | 'FEMALE';
      email: string;
      phone: string;
      nationalIdOrKebele?: string;
      campusAllocation?: string;
      departmentId: string;
      jobTitle?: string;
      hireDate: string;
      employmentType: 'Permanent' | 'FixedTerm' | 'Probation';
      salaryEtb?: number;
      qualificationName: string;
      institutionName?: string;
      graduationYear?: number;
      moeEquivalenceCertified?: boolean;
      teachingMajor: string;
      qualifiedSubjectIds: string[];
      requestedResponsibilities: Array<'ACT-08' | 'ACT-09' | 'ACT-10'>;
    }) => postJson('/api/v1/hr/teachers/existing', payload),
    [postJson],
  );

  const getEmployeeDossier = useCallback(
    async (employeeId: string) => getJson(`/api/v1/hr/employees/${employeeId}`),
    [getJson],
  );

  const updateEmployeeDossier = useCallback(
    async (employeeId: string, payload: Record<string, unknown>) =>
      postJson(`/api/v1/hr/employees/${employeeId}`, payload, 'PUT'),
    [postJson],
  );

  const resendEmployeeActivation = useCallback(
    async (employeeId: string) =>
      postJson(`/api/v1/hr/employees/${employeeId}/resend-activation`, {}),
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
      subjectId?: string;
      requiredMajor?: string;
      openPositions: number;
      qualificationRequired: string;
      experienceRequired?: string;
      requiredDocuments?: string[] | string;
      eligibilityRequirements?: string;
      openDate?: string;
      deadlineDate: string;
      status?: 'Draft' | 'Published';
      publishNow?: boolean;
    }) => postJson('/api/v1/hr/vacancies', { ...payload, status: payload.status || 'Published', publishNow: payload.status !== 'Draft' }),
    [postJson],
  );

  const updateVacancy = useCallback(
    async (vacancyId: string, payload: Record<string, unknown>) =>
      postJson(`/api/v1/hr/vacancies/${vacancyId}`, payload, 'PUT'),
    [postJson],
  );

  const publishDraftVacancy = useCallback(
    async (vacancyId: string) => postJson(`/api/v1/hr/vacancies/${vacancyId}/publish`, {}),
    [postJson],
  );

  const closeVacancy = useCallback(
    async (vacancyId: string) => postJson(`/api/v1/hr/vacancies/${vacancyId}/close`, {}),
    [postJson],
  );

  const getVacancyApplicants = useCallback(
    async (vacancyId: string) => getJson(`/api/v1/hr/vacancies/${vacancyId}/applicants`),
    [getJson],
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

  const reviewApplication = useCallback(
    async (
      appId: string,
      payload: {
        internalNotes?: string;
        qualificationsVerified?: boolean;
        moveToUnderReview?: boolean;
        comment?: string;
      },
    ) => postJson(`/api/v1/hr/applications/${appId}/review`, payload),
    [postJson],
  );

  const shortlistCandidate = useCallback(
    async (appId: string, comment?: string) =>
      postJson(`/api/v1/hr/applications/${appId}/shortlist`, { comment }),
    [postJson],
  );

  const rejectCandidate = useCallback(
    async (appId: string, reason: string, comment?: string) =>
      postJson(`/api/v1/hr/applications/${appId}/reject`, { reason, comment }),
    [postJson],
  );

  const scheduleInterview = useCallback(
    async (
      appId: string,
      scheduledAt: string,
      locationOrLink?: string,
      notes?: string,
    ) =>
      postJson(`/api/v1/hr/applications/${appId}/interviews`, {
        scheduledAt,
        locationOrLink,
        notes,
      }),
    [postJson],
  );

  const rescheduleInterview = useCallback(
    async (
      interviewId: string,
      scheduledAt: string,
      locationOrLink?: string,
      notes?: string,
    ) =>
      postJson(`/api/v1/hr/interviews/${interviewId}`, { scheduledAt, locationOrLink, notes }, 'PUT'),
    [postJson],
  );

  const recordEvaluation = useCallback(
    async (
      interviewId: string,
      score: number,
      recommendation: string,
      notes: string,
      outcomeSummary?: string,
    ) =>
      postJson(`/api/v1/hr/interviews/${interviewId}/evaluations`, {
        score,
        recommendation,
        notes,
        outcomeSummary,
      }),
    [postJson],
  );

  const recommendForHiring = useCallback(
    async (appId: string, comment?: string, internalNotes?: string) =>
      postJson(`/api/v1/hr/applications/${appId}/recommend`, { comment, internalNotes }),
    [postJson],
  );

  const submitCandidateToDirector = useCallback(
    async (appId: string, comment?: string) =>
      postJson(`/api/v1/hr/applications/${appId}/submit-director`, { comment }),
    [postJson],
  );

  const issueEmploymentOffer = useCallback(
    async (
      appId: string,
      payload: {
        salaryEtb: number;
        contractType: 'Permanent' | 'FixedTerm' | 'Probation';
        startDate: string;
        expiresInDays?: number;
        notes?: string;
      },
    ) => postJson(`/api/v1/hr/applications/${appId}/issue-offer`, payload),
    [postJson],
  );

  const onboardHiredCandidate = useCallback(
    async (appId: string, payload?: Record<string, unknown>) =>
      postJson(`/api/v1/hr/applications/${appId}/onboard`, payload || {}),
    [postJson],
  );

  const closeApplication = useCallback(
    async (appId: string, comment?: string) =>
      postJson(`/api/v1/hr/applications/${appId}/close`, { comment }),
    [postJson],
  );

  const updateApplicationStatus = useCallback(
    async (
      appId: string,
      status: string,
      comment?: string,
      reason?: string,
      internalNotes?: string,
    ) =>
      postJson(`/api/v1/hr/applications/${appId}/status`, {
        status,
        comment,
        reason,
        internalNotes,
      }),
    [postJson],
  );

  const communicateWithApplicant = useCallback(
    async (appId: string, subject: string, message: string) =>
      postJson(`/api/v1/hr/applications/${appId}/communicate`, { subject, message }),
    [postJson],
  );

  const resendApplicationNotification = useCallback(
    async (appId: string, templateType?: string) =>
      postJson(`/api/v1/hr/applications/${appId}/resend-notification`, { templateType }),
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
    subjects,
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
    reviewApplication,
    shortlistCandidate,
    rejectCandidate,
    scheduleInterview,
    rescheduleInterview,
    recordEvaluation,
    recommendForHiring,
    submitCandidateToDirector,
    issueEmploymentOffer,
    onboardHiredCandidate,
    closeApplication,
    updateApplicationStatus,
    communicateWithApplicant,
    resendApplicationNotification,
    createEmployee,
    registerExistingTeacher,
    getEmployeeDossier,
    updateEmployeeDossier,
    resendEmployeeActivation,
    issueContract,
    createCredential,
    verifyCredential,
    publishVacancy,
    updateVacancy,
    publishDraftVacancy,
    closeVacancy,
    getVacancyApplicants,
    updateProfile,
  };
}

// One store per role section (mounted by the role's layout); see shared-role-store.tsx.
const sharedHrStore = createSharedRoleStore(useHrStoreState, (store) => void store.refresh());
export const HrStoreProvider = sharedHrStore.Provider;
export const useHrStore = sharedHrStore.useStore;
