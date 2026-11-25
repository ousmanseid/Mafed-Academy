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
}

export interface CurriculumItemDto {
  id: string;
  academicYearId: string;
  gradeId: string;
  streamId?: string | null;
  subjectId: string;
  weeklyPeriods: number;
  passingMark?: number | string | null;
  maxMarks?: number | string | null;
  semester?: string | null;
  subject: SubjectDto;
  grade?: GradeDto;
  stream?: StreamDto | null;
}

export interface RegistrarStudentRow {
  id: string;
  studentCode: string;
  fullName: string;
  email: string;
  phone: string;
  gender: string;
  username: string;
  accountStatus: string;
  mustChangePassword: boolean;
  lifecycleStatus: string;
  withdrawalDate?: string | null;
  withdrawalReason?: string | null;
  emailSent?: boolean | null;
  emailError?: string | null;
  latestEnrollment?: {
    id: string;
    academicYearId: string;
    academicYear: string;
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
  };
  payments?: Array<{
    receiptNumber?: string | null;
    provider?: string;
    providerReference?: string;
  }>;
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
