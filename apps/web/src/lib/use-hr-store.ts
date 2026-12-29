'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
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
import { announceDataLoad, onDataRetry } from './section-loader';
import { expireClientCache, invalidateClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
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

export interface HrContractTerms {
  versionNo: number;
  positionTitle?: string | null;
  departmentName?: string | null;
  contractType?: string | null;
  salaryEtb?: number | null;
  benefits?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  workingHours?: string | null;
  otherTerms?: string | null;
  issuedAt?: string | null;
  expiresAt?: string | null;
  acceptedVersion?: number | null;
  respondedAt?: string | null;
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
  /** Linked user account status of the hired teacher (PendingActivation / Active / ...). */
  hiredAccountStatus?: string | null;
  hiredMustChangePassword?: boolean;
  /** Canonical hiring stage derived by the API (DIRECTOR_APPROVED → CONTRACT_SENT → HR_ONBOARDING …). */
  workflowStage?: string;
  contractStatus?: 'NOT_SENT' | 'SENT' | 'EXPIRED' | 'ACCEPTED' | 'DECLINED' | 'REJECTED' | string;
  contract?: HrContractTerms | null;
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

function getHrSlices(pathname: string | null): string[] {
  if (!pathname) {
    return [
      'overview',
      'departments',
      'subjects',
      'employees',
      'vacancies',
      'candidates',
      'hiringDocket',
      'leaves',
      'credentials',
      'contracts',
      'profile',
    ];
  }
  if (pathname.startsWith('/hr/employees')) return ['employees', 'departments', 'subjects'];
  if (pathname.startsWith('/hr/vacancies')) return ['vacancies', 'departments', 'subjects'];
  if (pathname.startsWith('/hr/candidates')) return ['candidates', 'vacancies', 'departments', 'subjects'];
  if (pathname.startsWith('/hr/hiring')) return ['hiringDocket'];
  if (pathname.startsWith('/hr/leaves')) return ['leaves', 'employees'];
  if (pathname.startsWith('/hr/credentials')) return ['credentials', 'employees'];
  // The Contracts page also lists accepted candidate contracts awaiting teacher registration.
  if (pathname.startsWith('/hr/contracts')) return ['contracts', 'employees', 'hiringDocket'];
  if (pathname.startsWith('/hr/profile')) return ['profile'];
  return ['overview', 'employees', 'leaves', 'hiringDocket'];
}

function useHrStoreState(enabled = true) {
  const pathname = useOptionalPathname();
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
  const loadedSlicesRef = useRef<Set<string>>(new Set());
  /** Slices whose data has been shown before (kept across refreshes; see `blocking` in refresh). */
  const seenSlicesRef = useRef<Set<string>>(new Set());
  const blockingLoadsRef = useRef(0);

  const refresh = useCallback(
    async (force = false, quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return;
      if (force) {
        for (const slice of loadedSlicesRef.current) seenSlicesRef.current.add(slice);
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/hr/');
      }
      const needed = getHrSlices(prefetchPath ?? pathname).filter(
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
              cachedSectionJson<HrMetrics>('/api/v1/hr/overview', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Overview');
                else {
                  setMetrics(data);
                  loadedSlicesRef.current.add('overview');
                }
              }),
            );
          } else if (slice === 'departments') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/departments', { force, ttlMs: 60_000 }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Departments');
                  else {
                    if (Array.isArray(data)) setDepartments(data);
                    loadedSlicesRef.current.add('departments');
                  }
                },
              ),
            );
          } else if (slice === 'subjects') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/subjects', { force, ttlMs: 60_000 }).then(
                ({ ok, data }) => {
                  if (!ok || !data) failedSections.push('Subjects');
                  else {
                    if (Array.isArray(data)) setSubjects(data);
                    loadedSlicesRef.current.add('subjects');
                  }
                },
              ),
            );
          } else if (slice === 'employees') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/employees', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Employees');
                else {
                  if (Array.isArray(data)) {
                    setEmployees(
                      data.map((e: any) => ({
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
                              ? 'PROBATION'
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
                              ? 'On Leave'
                              : e.employmentStatus === 'Suspended'
                                ? 'Suspended'
                                : 'Active',
                        credentialStatus:
                          e.credentialStatus === 'Verified' ? 'Verified' : 'Pending Document',
                        campusAllocation: e.campusAllocation || 'MAFED Academy Campus',
                        accountStatus: e.accountStatus || null,
                        username: e.username || null,
                        roles: Array.isArray(e.roles) ? e.roles : [],
                        accountStatusLabel: e.accountStatusLabel || null,
                        hiringContractStatus: e.contractStatus || null,
                        assignmentStatus: e.assignmentStatus,
                        activeAssignments: Array.isArray(e.activeAssignments) ? e.activeAssignments : [],
                        recruitmentCode: e.recruitment?.applicationCode || null,
                      })),
                    );
                  }
                  loadedSlicesRef.current.add('employees');
                }
              }),
            );
          } else if (slice === 'vacancies') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/vacancies', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Vacancies');
                else {
                  if (Array.isArray(data)) setVacancies(data);
                  loadedSlicesRef.current.add('vacancies');
                }
              }),
            );
          } else if (slice === 'candidates') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/candidates', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Candidates');
                else {
                  const apps = Array.isArray(data?.applications) ? data.applications : [];
                  setCandidates(
                    apps.map((a: any) => ({
                      ...a,
                      yearsExperience: a.experienceYears ?? 0,
                      rejectionReason: a.rejectionReason || a.decisionReason || undefined,
                      submittedAt: a.submittedAt ? String(a.submittedAt).split('T')[0]! : '',
                    })),
                  );
                  loadedSlicesRef.current.add('candidates');
                }
              }),
            );
          } else if (slice === 'hiringDocket') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/hiring-docket', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Hiring docket');
                else {
                  if (Array.isArray(data)) setHiringDocket(data);
                  loadedSlicesRef.current.add('hiringDocket');
                }
              }),
            );
          } else if (slice === 'leaves') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/leaves', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Leaves');
                else {
                  if (Array.isArray(data?.leaves)) {
                    setLeaves(
                      data.leaves.map((l: any) => ({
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
                  loadedSlicesRef.current.add('leaves');
                }
              }),
            );
          } else if (slice === 'credentials') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/credentials', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Credentials');
                else {
                  if (Array.isArray(data)) setCredentials(data);
                  loadedSlicesRef.current.add('credentials');
                }
              }),
            );
          } else if (slice === 'contracts') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/contracts', { force }).then(({ ok, data }) => {
                if (!ok || !data) failedSections.push('Contracts');
                else {
                  if (Array.isArray(data?.contracts)) {
                    setContracts(data.contracts);
                    if (data.summary) setContractSummary(data.summary);
                  }
                  loadedSlicesRef.current.add('contracts');
                }
              }),
            );
          } else if (slice === 'profile') {
            jobs.push(
              cachedSectionJson<any>('/api/v1/hr/profile', { force }).then(({ ok, data: prof }) => {
                if (!ok || !prof) failedSections.push('Profile');
                else {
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
                      'Authoritative staff lifecycle, contracts, leaves, and pedagogical compliance governance.',
                  });
                  loadedSlicesRef.current.add('profile');
                }
              }),
            );
          }
        }
        await Promise.all(jobs);
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Unable to synchronize HR records.');
      } finally {
        if (!prefetchPath) announceDataLoad({ source: 'hr', failedSections });
        if (blocking) blockingLoadsRef.current -= 1;
        if (blocking && blockingLoadsRef.current === 0) setLoading(false);
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('hr', () => void refresh(true));
  }, [refresh, enabled]);

  /**
   * Re-reads only the hiring docket, bypassing the client cache. Candidates accept or decline their
   * contract outside HR's session, so pages that show contract status poll this while visible.
   */
  const refreshHiringDocket = useCallback(async () => {
    if (!enabled) return;
    invalidateClientCache('/api/v1/hr/hiring-docket');
    const { ok, data } = await cachedSectionJson<any>('/api/v1/hr/hiring-docket', { force: true });
    if (ok && Array.isArray(data)) {
      setHiringDocket(data);
      loadedSlicesRef.current.add('hiringDocket');
    }
  }, [enabled]);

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
      invalidateClientCache('/api/v1/hr/');
      invalidateClientCache('/api/v1/staff/');
      invalidateClientCache('/api/v1/depthead/');
      void refresh(true, true); // confirmed by the server: reload in the background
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
        endDate?: string | null;
        positionTitle?: string;
        benefits?: string;
        workingHours?: string;
        otherTerms?: string;
        expiresInDays?: number;
        notes?: string;
      },
    ) => postJson(`/api/v1/hr/applications/${appId}/issue-offer`, payload),
    [postJson],
  );

  /** Re-sends the contract email with a fresh single-use link (older links stop working). */
  const resendContractOffer = useCallback(
    async (appId: string) => postJson(`/api/v1/hr/applications/${appId}/resend-contract`, {}),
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
    refreshHiringDocket,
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
    resendContractOffer,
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
const sharedHrStore = createSharedRoleStore(useHrStoreState, (store) => void store.refresh(true, true), {
  // Hiring, contracts, leave and director decisions made by others refresh the HR dashboard.
  domains: ['hr', 'director', 'notifications'],
  refresh: (store) => void store.refresh(true, true),
}, '/hr');
export const HrStoreProvider = sharedHrStore.Provider;
export const useHrStore = sharedHrStore.useStore;
