/**
 * MAFED School Management System — Admissions Officer Domain Engine & Authoritative Data Store
 * Actor: ACT-05 (Admission Officer / Senior Intake Coordinator)
 * Primary Documentation References:
 * - MOD-02 & MOD-13 (Admissions & Matriculation Management)
 * - WF-01 (Standard Admission to Student Portal: UC-05..UC-09, UC-13)
 * - WF-02 (Transfer Admission & Prior School Clearance: UC-10, BR-010)
 * - REQ-ADM-01 (Campaign Governance & Seat Capacity: C-23, BR-009)
 * - REQ-ADM-03 & P-9 (Document Upload, Authenticity Review & Advisory Flags: BR-008, BR-031)
 * - REQ-ADM-04 (Entrance Examination & Interview Evaluation)
 * - REQ-ADM-05 & UC-08 (Admission Decision & Mandatory Rejection Reason: UAT-01, IC-10)
 * - Boundary of Authority: Pre-enrollment review only. Cannot mint Student IDs (ACT-04) or verify fees (ACT-07).
 */

export interface AdmissionsOfficerProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  tenureStartYear: string;
  department: string;
  activeCampaignRef: string;
  authorityStatement: string;
}

export interface AdmissionCampaignItem {
  id: string;
  campaignCode: string; // e.g. CMP-2026-FALL
  title: string;
  academicYear: string; // e.g. 2026–2027
  targetGrades: string[];
  totalSeatCapacity: number;
  allocatedOffersCount: number;
  totalApplicationsCount: number;
  status: 'Draft' | 'Active' | 'Closed';
  opensAt: string;
  closesAt: string;
  directorApprovedBy: string;
  directorApprovedDate: string;
}

export type ApplicationStatus =
  | 'Submitted'
  | 'DocumentsIncomplete'
  | 'UnderReview'
  | 'ReadyForDecision'
  | 'OfferExtended'
  | 'OfferAccepted'
  | 'OfferDeclined'
  | 'Enrolled'
  | 'Rejected'
  | 'WaitingList';

export interface ApplicantDossierItem {
  id: string;
  applicationNumber: string; // e.g. ADM-2026-000101
  fullName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  gradeTarget: string; // e.g. Grade 9, Grade 10, Grade 11
  streamTarget: string; // e.g. Foundation Secondary, Natural Science STEM, Social Science
  pathway: 'New' | 'Transfer';
  previousSchool?: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  submittedAt: string;
  status: ApplicationStatus;
  documentsVerified: boolean;
  appFeeVerified: boolean;
  entranceExamScore?: number; // 0 - 100
  interviewScore?: number; // 0 - 50
  notes?: string;
  decisionReason?: string; // Mandated for Rejection (UAT-01)
  assignedSection?: string;
}

export interface DocumentVerificationItem {
  id: string;
  applicantId: string;
  applicantName: string;
  applicationNumber: string;
  documentType:
    | 'Birth Certificate'
    | 'Prior School Transcript'
    | 'Transfer Clearance Letter'
    | 'National ID / Passport'
    | 'Immunization Card';
  fileName: string;
  fileSizeKb: number;
  uploadedAt: string;
  status: 'Pending' | 'Verified' | 'Rejected';
  advisoryRuleFlag?: string; // INT-08 advisory check (BR-031)
  rejectionReason?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface EntranceExamScheduleItem {
  id: string;
  examCode: string; // e.g. EXM-2026-G9-01
  title: string;
  targetGrade: string;
  examDate: string;
  hallLocation: string;
  candidatesScheduled: number;
  completedScoringCount: number;
  invigilatorName: string;
  status: 'Scheduled' | 'In Progress' | 'Completed';
}

export interface TransferClearanceItem {
  id: string;
  transferRecordRef: string; // e.g. TR-2026-001
  applicantName: string;
  applicationNumber: string;
  priorSchoolName: string;
  priorGrade: string;
  intendedGrade: string;
  officialTranscriptAttached: boolean;
  conductClearanceAttached: boolean;
  status: 'Clearance Verified' | 'Pending Prior School Confirmation' | 'Disciplinary Hold';
  moeTransferVerificationCode: string;
  verifiedDate?: string;
  verifiedByOfficer?: string;
}

export interface AdmissionsMetrics {
  totalApplications: number;
  submittedAwaitingTriage: number;
  documentsUnderReview: number;
  readyForDecision: number;
  offersExtended: number;
  offersAccepted: number;
  waitingListCount: number;
  rejectedCount: number;
  seatCapacityTotal: number;
  seatUtilizationPct: number;
}

export const INITIAL_ADMISSIONS_OFFICER_PROFILE: AdmissionsOfficerProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  tenureStartYear: '',
  department: '',
  activeCampaignRef: '',
  authorityStatement: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_ADMISSION_CAMPAIGNS: AdmissionCampaignItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_APPLICANT_DOSSIERS: ApplicantDossierItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_DOCUMENT_VERIFICATIONS: DocumentVerificationItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ENTRANCE_EXAMS: EntranceExamScheduleItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_TRANSFER_CLEARANCES: TransferClearanceItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ADMISSIONS_METRICS: AdmissionsMetrics = {
  totalApplications: 0,
  submittedAwaitingTriage: 0,
  documentsUnderReview: 0,
  readyForDecision: 0,
  offersExtended: 0,
  offersAccepted: 0,
  waitingListCount: 0,
  rejectedCount: 0,
  seatCapacityTotal: 0,
  seatUtilizationPct: 0,
}; // ZERO-MOCK: fabricated records removed
