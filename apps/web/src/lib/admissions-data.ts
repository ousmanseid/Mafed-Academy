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
  id: 'adm-biruk-005',
  fullName: 'Biruk Worku Tesfaye',
  staffId: 'STF-ADM-0052',
  roleTitle: 'Senior Admissions Officer & Intake Coordinator',
  email: 'admissions@mafed.edu.et',
  phone: '+251 11 663 2105',
  officeLocation: 'Admissions & Matriculation Hall, Ground Floor, Bole Campus (HQ)',
  tenureStartYear: '2020',
  department: 'Office of Admissions & Student Intake',
  activeCampaignRef: 'CMP-2026-FALL',
  authorityStatement:
    'Authoritative stewardship over applicant intake triage, document authenticity verification, entrance assessment scoring, and recommendation decisions.',
};

export const INITIAL_ADMISSION_CAMPAIGNS: AdmissionCampaignItem[] = [
  {
    id: 'cmp-01',
    campaignCode: 'CMP-2026-FALL',
    title: 'Main Academic Year 2026–2027 Matriculation Campaign',
    academicYear: '2026–2027',
    targetGrades: ['Grade 9', 'Grade 10', 'Grade 11 (STEM)', 'Grade 11 (Social)', 'Grade 12'],
    totalSeatCapacity: 250,
    allocatedOffersCount: 165,
    totalApplicationsCount: 184,
    status: 'Active',
    opensAt: '2026-01-15T00:00:00Z',
    closesAt: '2026-09-15T23:59:59Z',
    directorApprovedBy: 'Dr. Girma Haile Mekonnen',
    directorApprovedDate: '2025-12-20',
  },
  {
    id: 'cmp-02',
    campaignCode: 'CMP-2026-MID',
    title: 'Semester II Mid-Year Transfer Intake (Grades 10–11)',
    academicYear: '2025–2026',
    targetGrades: ['Grade 10', 'Grade 11'],
    totalSeatCapacity: 30,
    allocatedOffersCount: 22,
    totalApplicationsCount: 28,
    status: 'Closed',
    opensAt: '2025-12-01T00:00:00Z',
    closesAt: '2026-01-10T23:59:59Z',
    directorApprovedBy: 'Dr. Girma Haile Mekonnen',
    directorApprovedDate: '2025-11-25',
  },
];

export const INITIAL_APPLICANT_DOSSIERS: ApplicantDossierItem[] = [
  {
    id: 'app-01',
    applicationNumber: 'ADM-2026-000101',
    fullName: 'Abel Yohannes Mekonnen',
    gender: 'MALE',
    dateOfBirth: '2010-04-12',
    gradeTarget: 'Grade 9',
    streamTarget: 'Foundation Secondary',
    pathway: 'New',
    parentName: 'Yohannes Mekonnen',
    parentPhone: '+251 91 123 4567',
    parentEmail: 'yohannes.m@gmail.com',
    submittedAt: 'Today, 10:14 AM',
    status: 'OfferExtended',
    documentsVerified: true,
    appFeeVerified: true,
    entranceExamScore: 88,
    interviewScore: 46,
    notes: 'Exemplary performance in mathematics and English aptitude.',
  },
  {
    id: 'app-02',
    applicationNumber: 'ADM-2026-000102',
    fullName: 'Lensa Girma Beyene',
    gender: 'FEMALE',
    dateOfBirth: '2008-08-25',
    gradeTarget: 'Grade 11',
    streamTarget: 'Natural Science STEM',
    pathway: 'Transfer',
    previousSchool: 'Cathedral Secondary School',
    parentName: 'Girma Beyene',
    parentPhone: '+251 91 234 5678',
    parentEmail: 'girma.b@ethionet.et',
    submittedAt: 'Today, 09:20 AM',
    status: 'OfferExtended',
    documentsVerified: true,
    appFeeVerified: true,
    entranceExamScore: 92,
    interviewScore: 48,
    notes: 'High honors in secondary physics olympiad; transfer clearance certified.',
  },
  {
    id: 'app-03',
    applicationNumber: 'ADM-2026-000103',
    fullName: 'Eyob Fikru Kassaye',
    gender: 'MALE',
    dateOfBirth: '2009-02-18',
    gradeTarget: 'Grade 10',
    streamTarget: 'Foundation Secondary',
    pathway: 'Transfer',
    previousSchool: 'Sandford International School',
    parentName: 'Fikru Kassaye',
    parentPhone: '+251 91 345 6789',
    parentEmail: 'fikru.k@outlook.com',
    submittedAt: 'Yesterday, 04:30 PM',
    status: 'UnderReview',
    documentsVerified: false,
    appFeeVerified: true,
    notes: 'Awaiting certified previous school conduct clearance letter.',
  },
  {
    id: 'app-04',
    applicationNumber: 'ADM-2026-000104',
    fullName: 'Saron Daniel Wolde',
    gender: 'FEMALE',
    dateOfBirth: '2008-11-04',
    gradeTarget: 'Grade 11',
    streamTarget: 'Social Science',
    pathway: 'New',
    parentName: 'Daniel Wolde',
    parentPhone: '+251 91 456 7890',
    parentEmail: 'daniel.w@yahoo.com',
    submittedAt: 'Yesterday, 02:15 PM',
    status: 'ReadyForDecision',
    documentsVerified: true,
    appFeeVerified: true,
    entranceExamScore: 78,
    interviewScore: 42,
    notes: 'All documents verified; ready for final outcome determination.',
  },
  {
    id: 'app-05',
    applicationNumber: 'ADM-2026-000105',
    fullName: 'Kidus Tsegaye Haile',
    gender: 'MALE',
    dateOfBirth: '2010-06-30',
    gradeTarget: 'Grade 9',
    streamTarget: 'Foundation Secondary',
    pathway: 'New',
    parentName: 'Tsegaye Haile',
    parentPhone: '+251 91 567 8901',
    parentEmail: 'tsegaye.h@gmail.com',
    submittedAt: 'Nov 18, 11:00 AM',
    status: 'DocumentsIncomplete',
    documentsVerified: false,
    appFeeVerified: true,
    notes: 'Official primary school leaving certificate scan illegible; re-upload requested.',
  },
  {
    id: 'app-06',
    applicationNumber: 'ADM-2026-000106',
    fullName: 'Hanna Solomon Kassa',
    gender: 'FEMALE',
    dateOfBirth: '2008-01-15',
    gradeTarget: 'Grade 11',
    streamTarget: 'Natural Science STEM',
    pathway: 'Transfer',
    previousSchool: 'Ethio-Parents School',
    parentName: 'Solomon Kassa',
    parentPhone: '+251 91 678 9012',
    parentEmail: 'solomon.kassa@gmail.com',
    submittedAt: 'Nov 17, 03:45 PM',
    status: 'WaitingList',
    documentsVerified: true,
    appFeeVerified: true,
    entranceExamScore: 71,
    interviewScore: 38,
    decisionReason: 'Seat capacity for Grade 11 STEM currently at maximum threshold (IC-10).',
  },
  {
    id: 'app-07',
    applicationNumber: 'ADM-2026-000107',
    fullName: 'Nahom Berhanu Tesfaye',
    gender: 'MALE',
    dateOfBirth: '2009-09-10',
    gradeTarget: 'Grade 10',
    streamTarget: 'Foundation Secondary',
    pathway: 'New',
    parentName: 'Berhanu Tesfaye',
    parentPhone: '+251 91 789 0123',
    parentEmail: 'berhanu.t@gmail.com',
    submittedAt: 'Nov 15, 01:20 PM',
    status: 'Rejected',
    documentsVerified: true,
    appFeeVerified: true,
    entranceExamScore: 42,
    interviewScore: 20,
    decisionReason:
      'Entrance examination score below the mandatory institutional proficiency minimum of 60% (UAT-01).',
  },
];

export const INITIAL_DOCUMENT_VERIFICATIONS: DocumentVerificationItem[] = [
  {
    id: 'doc-01',
    applicantId: 'app-01',
    applicantName: 'Abel Yohannes Mekonnen',
    applicationNumber: 'ADM-2026-000101',
    documentType: 'Birth Certificate',
    fileName: 'Abel_Yohannes_Birth_Certificate_Certified.pdf',
    fileSizeKb: 640,
    uploadedAt: 'Today, 10:14 AM',
    status: 'Verified',
    advisoryRuleFlag: 'INT-08: Verified Addis Ababa Vital Events Registration seal.',
    verifiedBy: 'Biruk Worku Tesfaye',
    verifiedAt: 'Today, 11:00 AM',
  },
  {
    id: 'doc-02',
    applicantId: 'app-02',
    applicantName: 'Lensa Girma Beyene',
    applicationNumber: 'ADM-2026-000102',
    documentType: 'Transfer Clearance Letter',
    fileName: 'Cathedral_Transfer_Clearance_Lensa.pdf',
    fileSizeKb: 920,
    uploadedAt: 'Today, 09:20 AM',
    status: 'Verified',
    advisoryRuleFlag: 'INT-08: Prior school stamp and MoE clearance serial confirmed.',
    verifiedBy: 'Biruk Worku Tesfaye',
    verifiedAt: 'Today, 10:05 AM',
  },
  {
    id: 'doc-03',
    applicantId: 'app-03',
    applicantName: 'Eyob Fikru Kassaye',
    applicationNumber: 'ADM-2026-000103',
    documentType: 'Prior School Transcript',
    fileName: 'Sandford_Grade9_Transcript_Eyob.pdf',
    fileSizeKb: 1240,
    uploadedAt: 'Yesterday, 04:30 PM',
    status: 'Pending',
    advisoryRuleFlag: 'Advisory Note: Official embossed stamp faint on page 2. Manual visual audit required.',
  },
  {
    id: 'doc-04',
    applicantId: 'app-05',
    applicantName: 'Kidus Tsegaye Haile',
    applicationNumber: 'ADM-2026-000105',
    documentType: 'Prior School Transcript',
    fileName: 'Kidus_Grade8_Ministry_Exam.jpg',
    fileSizeKb: 310,
    uploadedAt: 'Nov 18, 11:00 AM',
    status: 'Rejected',
    advisoryRuleFlag: 'Image resolution below minimum legibility threshold (300 DPI).',
    rejectionReason: 'Scan blurred and candidate examination number truncated. Please re-upload high-resolution PDF.',
    verifiedBy: 'Biruk Worku Tesfaye',
    verifiedAt: 'Nov 18, 02:15 PM',
  },
];

export const INITIAL_ENTRANCE_EXAMS: EntranceExamScheduleItem[] = [
  {
    id: 'exm-01',
    examCode: 'EXM-2026-G9-01',
    title: 'Grade 9 Scholastic Aptitude & Core Mathematics',
    targetGrade: 'Grade 9',
    examDate: '2026-11-28',
    hallLocation: 'Examination Hall B, Bole Campus HQ',
    candidatesScheduled: 45,
    completedScoringCount: 38,
    invigilatorName: 'Mulugeta Bekele (Math Dept Head)',
    status: 'Scheduled',
  },
  {
    id: 'exm-02',
    examCode: 'EXM-2026-G11-STEM',
    title: 'Grade 11 Advanced Physics & Chemistry Assessment',
    targetGrade: 'Grade 11 (STEM)',
    examDate: '2026-11-29',
    hallLocation: 'Science Wing Lecture Theatre 1',
    candidatesScheduled: 32,
    completedScoringCount: 32,
    invigilatorName: 'Samuel Mengistu Wolde (Science Dept Head)',
    status: 'Completed',
  },
];

export const INITIAL_TRANSFER_CLEARANCES: TransferClearanceItem[] = [
  {
    id: 'tr-01',
    transferRecordRef: 'TR-2026-001',
    applicantName: 'Lensa Girma Beyene',
    applicationNumber: 'ADM-2026-000102',
    priorSchoolName: 'Cathedral Secondary School',
    priorGrade: 'Grade 10',
    intendedGrade: 'Grade 11 (Natural Sciences)',
    officialTranscriptAttached: true,
    conductClearanceAttached: true,
    status: 'Clearance Verified',
    moeTransferVerificationCode: 'MOE-TR-AA-2026-9481',
    verifiedDate: '2026-11-20',
    verifiedByOfficer: 'Biruk Worku Tesfaye',
  },
  {
    id: 'tr-02',
    transferRecordRef: 'TR-2026-002',
    applicantName: 'Eyob Fikru Kassaye',
    applicationNumber: 'ADM-2026-000103',
    priorSchoolName: 'Sandford International School',
    priorGrade: 'Grade 9',
    intendedGrade: 'Grade 10',
    officialTranscriptAttached: true,
    conductClearanceAttached: false,
    status: 'Pending Prior School Confirmation',
    moeTransferVerificationCode: 'MOE-TR-AA-2026-0192',
  },
  {
    id: 'tr-03',
    transferRecordRef: 'TR-2026-003',
    applicantName: 'Hanna Solomon Kassa',
    applicationNumber: 'ADM-2026-000106',
    priorSchoolName: 'Ethio-Parents School',
    priorGrade: 'Grade 10',
    intendedGrade: 'Grade 11 (Natural Sciences)',
    officialTranscriptAttached: true,
    conductClearanceAttached: true,
    status: 'Clearance Verified',
    moeTransferVerificationCode: 'MOE-TR-AA-2026-5541',
    verifiedDate: '2026-11-18',
    verifiedByOfficer: 'Biruk Worku Tesfaye',
  },
];

export const INITIAL_ADMISSIONS_METRICS: AdmissionsMetrics = {
  totalApplications: 184,
  submittedAwaitingTriage: 22,
  documentsUnderReview: 31,
  readyForDecision: 42,
  offersExtended: 65,
  offersAccepted: 48,
  waitingListCount: 12,
  rejectedCount: 6,
  seatCapacityTotal: 250,
  seatUtilizationPct: 73.6,
};
