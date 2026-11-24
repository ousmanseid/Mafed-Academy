/**
 * MAFED School Management System — Parent & Guardian Domain Engine & Authoritative Data Store
 * Actor: ACT-12 (Parent / Guardian / Legal Ward Custodian)
 * Primary Documentation References: FR-007, FR-011, FR-016, FR-017, FR-018, UC-15, UC-22, UC-31, UC-35, UC-37, UC-44
 * Key Architectural Constraints:
 * - IC-03: Unique guardian-student relationship pair
 * - IC-04: Strict data isolation — unverified/pending relationships CANNOT view private academic marks or financial records
 * - Multi-child switcher with zero cross-child data leakage
 */

export interface ParentProfile {
  id: string;
  fullName: string;
  firstName: string;
  middleName: string;
  lastName: string;
  relationshipType: 'Father' | 'Mother' | 'LegalGuardian' | 'Sponsor';
  email: string;
  phone: string;
  secondaryPhone?: string;
  nationalIdNumber: string;
  addressSubcity: string;
  addressWoreda: string;
  addressHouseNo: string;
  addressCity: string;
  occupation: string;
  employer: string;
  preferredChannel: 'SMS' | 'EMAIL' | 'BOTH';
  verifiedAt: string;
}

export interface LinkedWard {
  linkId: string;
  studentId: string;
  studentCode: string; // Permanent ID (e.g. STD-2026-0042)
  fullName: string;
  firstName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  grade: string;
  section: string;
  stream: string;
  campus: string;
  homeroomTeacher: string;
  homeroomTeacherEmail: string;
  homeroomTeacherPhone: string;
  relationshipType: 'Father' | 'Mother' | 'LegalGuardian';
  verificationStatus: 'Verified' | 'Pending' | 'Rejected' | 'Revoked';
  verificationDate?: string;
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
  isPrimaryFinancialPayer: boolean;
  photoUrl?: string;

  // Real academic summary
  termGpa: number;
  cohortRank: string;
  attendancePct: number;
  totalSessions: number;
  presentSessions: number;
  lateSessions: number;
  excusedSessions: number;
  unexcusedSessions: number;

  // Real financial summary
  totalInvoicedEtb: number;
  totalPaidEtb: number;
  outstandingBalanceEtb: number;

  // Coursework summary
  pendingAssignmentsCount: number;
  nextAssignmentDeadline?: string;
}

export interface WardAttendanceSession {
  id: string;
  studentCode: string;
  attendanceDate: string;
  dayOfWeek: string;
  sessionType: 'Full Day' | 'Morning' | 'Afternoon';
  periodNo?: number;
  subjectName?: string;
  status: 'Present' | 'AbsentExcused' | 'AbsentUnexcused' | 'Late';
  recordedByTeacher: string;
  explanationSubmitted?: boolean;
  explanationText?: string;
  explanationStatus?: 'Submitted' | 'Under Review' | 'Approved' | 'Rejected';
  explanationDate?: string;
  evidenceFileName?: string;
}

export interface WardSubjectResult {
  id: string;
  studentCode: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  credits: number;
  assignmentScore: number;
  midtermScore: number;
  finalExamScore: number;
  totalScore: number;
  letterGrade: string;
  gpaPoint: number;
  remarks: string;
  isVerifiedByDeptHead: boolean;
  isSealedByRegistrar: boolean;
  status: 'Published' | 'Draft';
}

export interface WardFeeObligation {
  id: string;
  studentCode: string;
  monthNo: number;
  monthName: string;
  dueDate: string;
  amountDueEtb: number;
  amountAllocatedEtb: number;
  status: 'Paid' | 'Upcoming' | 'PendingVerification';
  receiptNumber?: string;
  paidDate?: string;
}

export interface WardPaymentRecord {
  id: string;
  studentCode: string;
  transactionReference: string;
  periodLabel: string;
  amountEtb: number;
  paymentMethod: string;
  status: 'Verified' | 'Pending Verification';
  submittedAt: string;
  receiptNumber?: string;
  verifiedAt?: string;
  slipFileName?: string;
}

export interface ParentRequestTicket {
  id: string;
  ticketNumber: string;
  studentCode: string;
  studentName: string;
  category: 'Teacher Conference' | 'Academic Inquiry' | 'Attendance Notice' | 'Fee Clarification' | 'Administrative General';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  subject: string;
  description: string;
  status: 'Submitted' | 'In Progress' | 'Resolved';
  assignedStaff: string;
  submittedAt: string;
  updatedAt: string;
  comments: {
    id: string;
    authorName: string;
    authorRole: string;
    body: string;
    createdAt: string;
  }[];
}

export interface ParentAnnouncement {
  id: string;
  title: string;
  summary: string;
  content: string;
  category: 'Academic' | 'Administrative' | 'Financial' | 'Parent-Teacher Meeting';
  publishedDate: string;
  authorName: string;
  authorRole: string;
  isPinned?: boolean;
}

export interface ParentNotification {
  id: string;
  title: string;
  message: string;
  category: 'ACADEMIC' | 'ATTENDANCE' | 'FINANCE' | 'MEETING' | 'LINK';
  studentCode?: string;
  timestamp: string;
  isRead: boolean;
  actionUrl?: string;
}

export const INITIAL_PARENT_PROFILE: ParentProfile = {
  id: '',
  fullName: '',
  firstName: '',
  middleName: '',
  lastName: '',
  relationshipType: '' as unknown as ParentProfile['relationshipType'],
  email: '',
  phone: '',
  nationalIdNumber: '',
  addressSubcity: '',
  addressWoreda: '',
  addressHouseNo: '',
  addressCity: '',
  occupation: '',
  employer: '',
  preferredChannel: '' as unknown as ParentProfile['preferredChannel'],
  verifiedAt: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_LINKED_WARDS: LinkedWard[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_WARD_ATTENDANCE: Record<string, WardAttendanceSession[]> = {}; // ZERO-MOCK: fabricated records removed

export const INITIAL_WARD_RESULTS: Record<string, WardSubjectResult[]> = {}; // ZERO-MOCK: fabricated records removed

export const INITIAL_WARD_FEE_OBLIGATIONS: Record<string, WardFeeObligation[]> = {}; // ZERO-MOCK: fabricated records removed

export const INITIAL_WARD_PAYMENTS: Record<string, WardPaymentRecord[]> = {}; // ZERO-MOCK: fabricated records removed

export const INITIAL_PARENT_REQUESTS: ParentRequestTicket[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_PARENT_ANNOUNCEMENTS: ParentAnnouncement[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_PARENT_NOTIFICATIONS: ParentNotification[] = []; // ZERO-MOCK: fabricated records removed
