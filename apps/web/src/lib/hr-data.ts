/**
 * MAFED School Management System — Human Resources Domain Engine & Authoritative Types
 * Actor: ACT-06 (Human Resources Officer / Faculty Lifecycle Lead)
 */

export interface HrOfficerProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  tenureStartYear: string;
  department: string;
  authorityStatement: string;
}

export interface EmployeeRecord {
  id: string;
  employeeCode: string; // e.g. EMP-2026-0012
  fullName: string;
  firstName?: string;
  lastName?: string;
  gender: 'MALE' | 'FEMALE';
  email: string;
  phone: string; // Ethiopian format: +251 9...
  nationalIdOrKebele: string;
  department: string;
  departmentId?: string | null;
  roleTitle: string;
  employmentStatus?: string;
  employmentType: 'FULL_TIME' | 'CONTRACT' | 'PROBATION';
  registrationSource?: string;
  teachingMajor?: string | null;
  qualifiedSubjectIds?: string[];
  hireDate: string;
  tenureYears: number;
  salaryMonthlyEtb: number;
  contractStatus: 'Active' | 'On Leave' | 'Suspended' | 'Terminated';
  credentialStatus: 'Verified' | 'Pending Document';
  campusAllocation: string;
  accountStatus?: string | null;
  username?: string | null;
  roles?: Array<{ code: string; name: string }>;
  /** 'Account Active' | 'Account Pending' | 'No Account' (derived by the API). */
  accountStatusLabel?: string | null;
  /** Recruitment contract state: CONTRACT_ACCEPTED | CONTRACT_PENDING | CONTRACT_ACTIVE | NO_CONTRACT. */
  hiringContractStatus?: string | null;
  /** ASSIGNED | AWAITING_ASSIGNMENT | INACTIVE, read live from teacher_assignment. */
  assignmentStatus?: 'ASSIGNED' | 'AWAITING_ASSIGNMENT' | 'INACTIVE' | string;
  activeAssignments?: Array<{
    id: string;
    gradeName: string;
    sectionName: string;
    subjectName: string;
    academicYearName: string;
  }>;
  recruitmentCode?: string | null;
}

export interface JobVacancyItem {
  id: string;
  vacancyCode: string;
  title: string;
  departmentId?: string;
  department: string;
  subjectId?: string | null;
  subjectName?: string | null;
  requiredMajor?: string | null;
  openPositions: number;
  qualificationRequired: string;
  experienceRequired?: string | null;
  requiredDocuments?: string[];
  eligibilityRequirements?: string | null;
  openDate?: string;
  deadlineDate: string;
  status: 'Draft' | 'Published' | 'Open' | 'Shortlisting' | 'Closed' | string;
  publishedAnnouncementId?: string | null;
  publishedAt?: string | null;
  applicantsCount: number;
  postedDate: string;
}

export interface CandidateApplication {
  id: string;
  applicationCode: string;
  candidateName: string;
  vacancyCode: string;
  vacancyTitle: string;
  email: string;
  phone: string;
  degree: string;
  yearsExperience: number;
  interviewScore?: number;
  status:
    | 'Submitted'
    | 'UnderReview'
    | 'Shortlisted'
    | 'InterviewScheduled'
    | 'InterviewCompleted'
    | 'Selected'
    | 'OnHold'
    | 'RecommendedForHiring'
    | 'AwaitingDirectorApproval'
    | 'Approved'
    | 'OfferIssued'
    | 'OfferAccepted'
    | 'OfferDeclined'
    | 'Hired'
    | 'Rejected'
    | 'Closed'
    | 'Interviewed'
    | 'SelectedForDirector';
  directorApprovalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  rejectionReason?: string;
  submittedAt: string;
}

export interface LeaveRequestItem {
  id: string;
  leaveRef: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  leaveType: 'ANNUAL' | 'SICK' | 'MATERNITY' | 'EMERGENCY' | 'RESEARCH';
  startDate: string;
  endDate: string;
  daysCount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reason: string;
  substituteTeacher?: string;
  decisionDate?: string;
  decidedBy?: string;
}

export interface CredentialAuditItem {
  id: string;
  employeeCode: string;
  employeeName: string;
  qualificationName: string;
  institutionName: string;
  graduationYear: number;
  moeEquivalenceCertified: boolean;
  status: 'Verified' | 'Pending Verification';
  verifiedDate?: string;
}

export interface HrMetrics {
  totalStaffCount: number;
  fullTimeCount: number;
  contractCount: number;
  activeVacanciesCount: number;
  openVacanciesCount?: number;
  draftVacanciesCount?: number;
  closedVacanciesCount?: number;
  totalApplicationsCount?: number;
  applicationsByStage?: Record<string, number>;
  interviewsScheduledCount?: number;
  hiredTeachersCount?: number;
  existingTeachersRegisteredCount?: number;
  pendingLeavesCount: number;
  pendingDirectorHiringCount: number;
  facultyRetentionPct: number;
  monthlyPayrollEtb: number;
  smtpConfigured?: boolean;
  missingSmtpConfig?: string[];
}

export const INITIAL_HR_OFFICER_PROFILE: HrOfficerProfile = {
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
}; // ZERO-MOCK

export const INITIAL_EMPLOYEES: EmployeeRecord[] = [];
export const INITIAL_VACANCIES: JobVacancyItem[] = [];
export const INITIAL_CANDIDATES: CandidateApplication[] = [];
export const INITIAL_LEAVE_REQUESTS: LeaveRequestItem[] = [];
export const INITIAL_CREDENTIAL_AUDITS: CredentialAuditItem[] = [];

export const INITIAL_HR_METRICS: HrMetrics = {
  totalStaffCount: 0,
  fullTimeCount: 0,
  contractCount: 0,
  activeVacanciesCount: 0,
  pendingLeavesCount: 0,
  pendingDirectorHiringCount: 0,
  facultyRetentionPct: 0,
  monthlyPayrollEtb: 0,
};
