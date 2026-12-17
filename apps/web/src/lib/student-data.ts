/**
 * MAFED School Management System — Student Domain Engine & Authoritative Data Store
 * Actor: ACT-11 (Student / Secondary Scholar)
 * Primary Reference: MAFED Complete Documentation Package (FR-006, FR-010, FR-011, FR-012, FR-013, FR-014, FR-015, FR-016, FR-017, FR-018, FR-022)
 */

export interface StudentProfile {
  id: string;
  studentIdNumber: string; // Permanent Student ID (IC-01: never reused)
  cardSerial: string; // Digital ID serial
  qrTokenHash: string;
  fullName: string;
  firstName: string;
  middleName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  email: string;
  phone: string;
  addressSubcity: string;
  addressCity: string;
  photoUrl?: string;
  
  // Official Enrollment Metadata (managed by Registrar - read-only for student)
  grade: string;
  section: string;
  stream: string;
  academicYear: string;
  term: string;
  enrollmentStatus: 'Active' | 'Pending' | 'Withdrawn';
  accountManagementMode?: 'Self' | 'Guardian' | string;
  mustChangePassword?: boolean;
  campus: string;
  homeroomTeacher: string;
  homeroomTeacherEmail: string;

  // Guardian details (read-only for student)
  guardianName: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianRelation: string;
}

export interface TimetablePeriod {
  periodNo: number;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  startTime: string;
  endTime: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  classroom: string;
  isLab?: boolean;
}

export interface AttendanceRecordItem {
  id: string;
  attendanceDate: string;
  dayOfWeek: string;
  sessionType: 'Morning' | 'Afternoon' | 'Full Day';
  periodNo?: number;
  subjectName?: string;
  subjectCode?: string;
  teacherName?: string;
  /** Teacher assigned to the course, section and year; empty when none is assigned. */
  instructorName?: string;
  status: 'Present' | 'AbsentUnexcused' | 'AbsentExcused' | 'Late' | 'PartialDay' | 'PendingReview';
  recordedByTeacher: string;
  explanationSubmitted?: boolean;
  explanationText?: string;
  explanationStatus?: 'Submitted' | 'Under Review' | 'Approved' | 'Rejected';
  explanationDate?: string;
  evidenceFileName?: string;
}

export interface AssignmentItem {
  id: string;
  subjectName: string;
  title: string;
  instructions: string;
  teacherName: string;
  assignedDate: string;
  dueDate: string;
  maxScore: number;
  allowLate: boolean;
  status: 'Published' | 'Closed';
  subjectCode?: string;
  learningMaterials?: { name: string; size: string; url: string }[];
  
  // Student Submission state
  submission?: {
    id?: string;
    versionNo: number;
    submittedAt: string;
    isLate: boolean;
    fileName: string;
    fileSize: string;
    notes?: string;
    status: 'Submitted' | 'Graded' | 'ResubmissionRequested';
    score?: number;
    teacherFeedback?: string;
    gradedAt?: string;
    allowResubmit?: boolean;
    /** Every file of this version, with a short-lived signed download link. */
    files?: { name: string; size: string; url: string }[];
  };
}

export interface ExaminationScheduleItem {
  id: string;
  title: string;
  subjectName: string;
  examType: 'Test' | 'Final' | 'National Model' | 'Practical';
  date: string;
  startTime: string;
  durationMinutes: number;
  classroomVenue: string;
  maxMarks: number;
  instructions: string;
  isPublished: boolean;
  subjectCode?: string;
  paperTitle?: string;
  time?: string;
  hall?: string;
  seatNumber?: string;
  invigilator?: string;
  allowedAids?: string[];
  /** Examination window (from the examination setup) when no per-paper sitting is scheduled. */
  windowStart?: string;
  windowEnd?: string;
}

export interface PublishedResultItem {
  id: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  credits: number;
  assignmentScore: number; // Max 20
  midtermScore: number; // Max 30
  finalExamScore: number; // Max 50
  totalScore: number; // Max 100
  letterGrade: string;
  gradeLetter?: string;
  gpaPoint: number;
  remarks?: string;
  publishedDate: string;
  status: 'Published' | 'Pending Approval' | 'Under Revision';
}

export interface MonthlyFeeObligation {
  periodNo: number;
  periodLabel: string; // e.g. "Month 1 (Tikimt)"
  monthNo?: number;
  monthName?: string;
  dueDate: string;
  amountDueEtb: number;
  amountAllocatedEtb: number;
  status: 'Paid' | 'Unpaid' | 'PartiallyPaid' | 'Upcoming' | 'PendingVerification' | 'Outstanding';
  receiptNumber?: string;
  paidDate?: string;
}

export interface PaymentTransaction {
  id: string;
  transactionReference: string;
  periodLabel: string;
  amountEtb: number;
  paymentMethod: string;
  status: 'Verified' | 'Pending Verification' | 'Rejected';
  submittedAt: string;
  receiptNumber?: string;
  receiptCode?: string;
  verifiedAt?: string;
}

export interface StudentAnnouncementItem {
  id: string;
  title: string;
  titleAmharic?: string;
  category: 'Academic' | 'Admissions' | 'Examination' | 'Policy' | 'Event';
  publishedAt: string;
  publishedDate?: string;
  summary?: string;
  content: string;
  contentAmharic?: string;
  publisherName: string;
  authorName?: string;
  authorRole?: string;
  targetAudience?: string;
  isPinned?: boolean;
  isRead?: boolean;
}

export interface StudentNotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'ASSIGNMENT' | 'ATTENDANCE' | 'EXAMINATION' | 'RESULT' | 'FINANCE' | 'SERVICE';
  timestamp: string;
  isRead: boolean;
  actionUrl: string;
}

export interface ServiceRequestItem {
  id: string;
  ticketNumber: string;
  category: 'Academic Inquiry' | 'Attendance Correction' | 'Document Request' | 'Fee Clarification' | 'General Support';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  subject: string;
  description: string;
  status: 'Submitted' | 'Assigned' | 'In Progress' | 'Resolved' | 'Closed';
  assignedOffice: string;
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

// ==============================================================================
// ZERO-MOCK: no seeded student records
// ==============================================================================

export const EMPTY_STUDENT_PROFILE: StudentProfile = {
  id: '',
  studentIdNumber: '',
  cardSerial: '',
  qrTokenHash: '',
  fullName: '',
  firstName: '',
  middleName: '',
  lastName: '',
  gender: 'MALE',
  dateOfBirth: '',
  email: '',
  phone: '',
  addressSubcity: '',
  addressCity: '',
  grade: '',
  section: '',
  stream: '',
  academicYear: '',
  term: '',
  enrollmentStatus: 'Pending',
  accountManagementMode: 'Guardian',
  mustChangePassword: false,
  campus: '',
  homeroomTeacher: '',
  homeroomTeacherEmail: '',
  guardianName: '',
  guardianPhone: '',
  guardianEmail: '',
  guardianRelation: '',
};

export const INITIAL_STUDENT_PROFILE: StudentProfile = EMPTY_STUDENT_PROFILE; // ZERO-MOCK: fabricated records removed

export const INITIAL_TIMETABLE: TimetablePeriod[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ATTENDANCE_RECORDS: AttendanceRecordItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ASSIGNMENTS: AssignmentItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_EXAMINATIONS: ExaminationScheduleItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_PUBLISHED_RESULTS: PublishedResultItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_MONTHLY_OBLIGATIONS: MonthlyFeeObligation[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_PAYMENT_TRANSACTIONS: PaymentTransaction[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_STUDENT_ANNOUNCEMENTS: StudentAnnouncementItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_STUDENT_NOTIFICATIONS: StudentNotificationItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_SERVICE_REQUESTS: ServiceRequestItem[] = []; // ZERO-MOCK: fabricated records removed
