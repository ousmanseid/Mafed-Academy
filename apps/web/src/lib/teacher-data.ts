/**
 * MAFED School Management System — Teacher & Faculty Domain Engine & Authoritative Data Store
 * Actor: ACT-08 (Teacher / Subject Instructor / Classroom Faculty)
 * Primary Documentation References:
 * - MOD-04 (Timetable & Classroom Scheduling)
 * - MOD-05 (Student Attendance & Period Roll-Call: BR-010)
 * - MOD-06 (Curriculum, Lesson Plans & Coursework Syllabus)
 * - MOD-07 (Homework & Assignment Management)
 * - MOD-08 / WF-06 (Assessment, Continuous Assessment & Marks Entry: BR-004, BR-005)
 * - MOD-14 (Keleme AI Pedagogical & Lesson Planning Assistant)
 * - Boundary of Authority: Teacher records attendance, creates assignments, grades coursework, and enters raw marks (/100) for assigned sections. Cannot unilaterally publish final report cards or moderate across departments (moderation requires Department Head ACT-09 per BR-005).
 */

export interface TeacherProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  department: string;
  qualifications: string;
  assignedClasses: string[];
  academicYear: string;
  authorityStatement: string;
}

export interface TimetableSlot {
  id: string;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  periodNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  gradeSection: string;
  room: string;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  periodNumber: number;
  gradeSection: string;
  studentCode: string;
  studentName: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
  remarks?: string;
  notifiedParent?: boolean;
}

export interface GradebookEntry {
  id: string;
  studentCode: string;
  studentName: string;
  gradeSection: string;
  subject: string;
  assignmentScore: number; // /20 Formative continuous assessment
  midtermScore: number; // /30 Midterm examination
  finalExamScore: number; // /50 Summative final examination
  totalScore: number; // /100 Total marks
  letterGrade: string; // 'A+', 'A', 'B', etc.
  moderationStatus: 'DRAFT' | 'SUBMITTED_TO_DEPT_HEAD' | 'MODERATED' | 'PUBLISHED';
  lastUpdated: string;
}

export interface TeacherAssignment {
  id: string;
  assignmentCode: string; // ASN-2026-M101
  title: string;
  gradeSection: string;
  subject: string;
  maxScore: number;
  dueDate: string;
  assignedDate: string;
  status: 'ACTIVE' | 'CLOSED' | 'EVALUATED';
  submissionCount: number;
  totalStudents: number;
  description: string;
}

export interface StudentSubmission {
  id: string;
  assignmentCode: string;
  studentCode: string;
  studentName: string;
  submittedAt: string;
  fileName: string;
  status: 'SUBMITTED' | 'GRADED';
  grade?: number;
  feedback?: string;
}

export interface LessonPlan {
  id: string;
  lessonCode: string; // LP-MATH-01
  weekNumber: number;
  topic: string;
  gradeSection: string;
  learningObjectives: string[];
  moeStandard: string;
  status: 'Approved' | 'In_Progress' | 'Draft';
}

export interface TeacherMetrics {
  totalAssignedStudents: number;
  weeklyTeachingHours: number;
  activeSectionsCount: number;
  pendingAssignmentGrading: number;
  attendanceRatePct: number;
  gradebookCompletionPct: number;
}

export const INITIAL_TEACHER_PROFILE: TeacherProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  department: '',
  qualifications: '',
  assignedClasses: [],
  academicYear: '',
  authorityStatement: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_TIMETABLE_SLOTS: TimetableSlot[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ATTENDANCE_RECORDS: AttendanceRecord[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_GRADEBOOK_ENTRIES: GradebookEntry[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_TEACHER_ASSIGNMENTS: TeacherAssignment[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_STUDENT_SUBMISSIONS: StudentSubmission[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_LESSON_PLANS: LessonPlan[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_TEACHER_METRICS: TeacherMetrics = {
  totalAssignedStudents: 0,
  weeklyTeachingHours: 0,
  activeSectionsCount: 0,
  pendingAssignmentGrading: 0,
  attendanceRatePct: 0,
  gradebookCompletionPct: 0,
}; // ZERO-MOCK: fabricated records removed
