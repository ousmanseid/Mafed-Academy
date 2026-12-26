export interface AcademicYearDto {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  isCurrent: boolean;
  terms?: Array<{
    id: string;
    code: string;
    name: string;
    sequenceNo: number;
    startDate: string;
    endDate: string;
    isCurrent?: boolean;
  }>;
}

export interface GradeDto {
  id: string;
  gradeNumber: number;
  name: string;
  requiresStream: boolean;
  isActive: boolean;
}

export interface StreamDto {
  id: string;
  code: string;
  name: string;
}

export interface SectionDto {
  id: string;
  name: string;
  capacity: number;
  occupied: number;
  isActive: boolean;
  academicYearId: string;
  gradeId: string;
  streamId?: string | null;
  academicYear?: { id: string; code: string; name: string };
  grade?: { id: string; gradeNumber: number; name: string };
  stream?: { id: string; code: string; name: string } | null;
}

export interface DepartmentDto {
  id: string;
  code: string;
  name: string;
}

export interface SubjectDto {
  id: string;
  code: string;
  name: string;
  departmentId: string;
  department?: DepartmentDto | null;
  isActive: boolean;
  description?: string | null;
  /** Grades the subject is taught in (subject_grade). */
  gradeIds?: string[];
  grades?: Array<{ id: string; gradeNumber: number; name: string }>;
}

export type CourseAcademicStatus = 'Published' | 'MarksEntered' | 'NoMarks' | 'NewlyRegistered';

/** One registered course of the Registrar's course storage (GET /academics/course-storage). */
export interface StoredCourseDto {
  id: string;
  curriculumId: string;
  academicYearId: string;
  gradeId: string;
  grade: { id: string; name: string; gradeNumber: number };
  streamId: string | null;
  stream: { id: string; code: string; name: string } | null;
  sectionId: string | null;
  sectionName: string | null;
  subjectId: string;
  subject: { id: string; code: string; name: string; description: string | null; isActive: boolean; department: DepartmentDto | null };
  semester: string;
  weeklyPeriods: number;
  passingMark: number | null;
  maxMarks: number;
  isActive: boolean;
  displayOrder: number;
  enrolledStudents: number;
  studentsWithMarks: number;
  studentsWithPublishedResults: number;
  academicStatus: CourseAcademicStatus;
}

export interface CourseStorageDto {
  academicYear: { id: string; code: string; name: string; status: string; isCurrent: boolean };
  summary: { courses: number; active: number; published: number; withMarks: number };
  courses: StoredCourseDto[];
  available: Array<{ id: string; code: string; name: string; department: DepartmentDto | null }>;
}

export interface CurriculumItemDto {
  id: string;
  academicYearId: string;
  gradeId: string;
  streamId?: string | null;
  /** Set when the course belongs to one section only; empty for the whole grade. */
  sectionId?: string | null;
  sectionName?: string | null;
  subjectId: string;
  weeklyPeriods: number;
  passingMark?: number | string | null;
  maxMarks?: number | string | null;
  semester?: string | null;
  subject: SubjectDto;
  grade?: GradeDto;
  stream?: StreamDto | null;
}

export interface RegistrarStudentGuardianItem {
  linkId: string;
  guardianId: string;
  fullName: string;
  email: string;
  phone: string;
  relationshipType: string;
  verificationStatus: string;
  isPrimary: boolean;
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
}

export interface RegistrarStudentEnrollmentItem {
  id: string;
  academicYearId: string;
  academicYear: string;
  academicYearName?: string;
  gradeId: string;
  gradeName: string;
  sectionId?: string | null;
  sectionName?: string | null;
  streamId?: string | null;
  streamName?: string | null;
  pathway: string;
  status: string;
  enrolledAt?: string;
}

export interface RegistrarStudentRow {
  id: string;
  studentCode: string;
  accountManagementMode?: string;
  fullName: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth?: string;
  address?: string;
  username: string;
  accountStatus: string;
  mustChangePassword: boolean;
  lifecycleStatus: string;
  withdrawalDate?: string | null;
  withdrawalReason?: string | null;
  emailSent?: boolean | null;
  emailError?: string | null;
  registrationStatus?: string;
  accountProvisioningStatus?: string;
  credentialsDeliveryStatus?: string;
  studentActivationStatus?: string;
  academicRecordsCount?: number;
  semesters?: string[];
  activeIdCard?: {
    id: string;
    cardSerial: string;
    status: string;
    issuedAt: string;
  } | null;
  guardians?: RegistrarStudentGuardianItem[];
  enrollments?: RegistrarStudentEnrollmentItem[];
  latestEnrollment?: {
    id: string;
    academicYearId: string;
    academicYear: string;
    academicYearName?: string;
    gradeId: string;
    gradeName: string;
    sectionId?: string | null;
    sectionName?: string | null;
    streamId?: string | null;
    streamName?: string | null;
    pathway: string;
    status: string;
  } | null;
}

/** A row of the paged roster: the enrollment shown for the chosen filters and its annual result. */
export interface RosterStudentRow extends RegistrarStudentRow {
  rosterEnrollment: RegistrarStudentEnrollmentItem | null;
  resultOutcome: 'Pass' | 'Fail' | 'Pending';
  progressionStatus: string | null;
  annualAverage: number | null;
}

export interface GuardianDirectoryRow {
  id: string;
  personId: string;
  fullName: string;
  email: string;
  phone: string;
  nationalId?: string | null;
  address?: string | null;
  occupation?: string | null;
  preferredChannel?: string;
  defaultRelationship?: string | null;
  notes?: string | null;
  username: string;
  accountStatus: string;
  activatedAt?: string | null;
  lastLoginAt?: string | null;
  lastEmailDispatch?: {
    emailSent?: boolean;
    emailStatus?: string;
    emailError?: string | null;
    toEmail?: string;
    dispatchedAt?: string;
  } | null;
  linkedStudentsCount: number;
  links: Array<{
    linkId: string;
    studentId: string;
    studentCode: string;
    studentName: string;
    grade: string;
    relationshipType: string;
    verificationStatus: string;
    isPrimary: boolean;
    isActive: boolean;
  }>;
}

export interface GuardianLinkRow {
  id: string;
  guardianId: string;
  guardianName: string;
  guardianEmail: string;
  guardianPhone: string;
  guardianNationalId?: string | null;
  guardianAddress?: string | null;
  guardianAccountStatus: string;
  guardianUsername: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  grade: string;
  section?: string | null;
  academicYear?: string;
  relationshipType: string;
  verificationStatus: string;
  isPrimary: boolean;
  isActive: boolean;
  academicAccess: boolean;
  financialAccess: boolean;
  notificationAccess: boolean;
  effectiveDate?: string | null;
  remarks?: string | null;
  rejectionReason?: string | null;
  legalDocumentFileId?: string | null;
  legalDocument?: {
    id: string;
    documentFileId: string;
    fileName: string;
    mimeType: string;
    viewUrl: string;
    downloadUrl: string;
  } | null;
  verifiedByName?: string | null;
  verifiedAt?: string | null;
  deactivatedAt?: string | null;
  deactivationReason?: string | null;
  createdAt: string;
}

export interface ReadyApplicationRow {
  id: string;
  applicationNumber: string;
  pathway: string;
  studentName: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  gradeLevel: string;
  targetGradeId?: string | null;
  streamName: string;
  targetStreamId?: string | null;
  previousSchool?: string;
  lastGradeCompleted?: string | null;
  status: string;
  financeStatus: string;
  parentContact?: {
    guardianFullName?: string;
    guardianPhone?: string;
    guardianEmail?: string;
    guardianRelationship?: string;
    guardianIdDocumentFileId?: string | null;
  };
  previousSchoolReferenceId?: string | null;
  previousSchoolUnlisted?: boolean;
  payments?: Array<{
    receiptNumber?: string | null;
    provider?: string;
    providerReference?: string;
  }>;
  /**
   * Finance gate 2: registration fees (Registration and Enrollment items of the approved tariff). Null when no
   * registration invoice exists yet (none required, or issued at registration time).
   */
  registrationFees?: {
    invoiceNumber: string;
    totalEtb: number;
    paidEtb: number;
    outstandingEtb: number;
    status: 'Paid' | 'PartiallyPaid' | 'Unpaid' | string;
  } | null;
}

export interface StudentHistoryResponse {
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    currentLifecycleStatus: string;
    enrollments: Array<{
      id: string;
      academicYearId: string;
      academicYear: string;
      gradeId: string;
      gradeName: string;
      sectionId?: string | null;
      sectionName?: string | null;
      streamName?: string | null;
      status: string;
      pathway: string;
    }>;
  };
  records: Array<{
    id: string;
    academicYear: string;
    gradeLevel: string;
    sectionName?: string | null;
    schoolName: string;
    sourceType: string;
    termName: string;
    subjects: Array<{
      subjectName: string;
      subjectCode?: string;
      score: number;
      maxMarks?: number;
      rank?: number | null;
    }>;
    totalMarks: number;
    maxTotalMarks: number;
    average: number;
    rank?: number | null;
    promotionStatus?: string | null;
  }>;
  annualSummaries?: Array<{
    academicYear: string;
    gradeLevel: string;
    sectionName?: string | null;
    schoolName: string;
    sourceType: string;
    semester1: any | null;
    semester2: any | null;
    annual: {
      totalMarks: number;
      maxTotalMarks: number;
      average: number;
      annualRank?: number | null;
      cohortSize?: number;
      promotionStatus?: string;
      subjects: Array<{
        subjectName: string;
        semester1Score: number | null;
        semester2Score: number | null;
        annualAverage: number;
        maxMarks: number;
      }>;
    } | null;
  }>;
  groupedByYear?: Array<any>;
}

export function extractApiError(json: any, fallback: string): string {
  if (!json) return fallback;
  if (typeof json.error === 'string') return json.error;
  if (json.error?.message) return String(json.error.message);
  if (json.message) return String(json.message);
  return fallback;
}
