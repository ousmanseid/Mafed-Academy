/**
 * MAFED School Management System — Department Head Domain Engine & Authoritative Data Store
 * Actor: ACT-09 (Department Head / Appointed Academic Leadership)
 * Primary Documentation References:
 * - MOD-06 (Curriculum, Syllabi & Lesson Plan Moderation: FR-012)
 * - MOD-08 / WF-06 (Continuous Assessment & Mark Batch Moderation: BR-004, BR-005, IC-05)
 * - MOD-04 (Departmental Subject Timetable & Faculty Workload Oversight)
 * - MOD-12 (Teacher Pedagogical Observation & Mentorship)
 * - MOD-14 (Keleme AI Departmental Pacing & Curricular Intelligence)
 * - Boundary of Authority: Department Head approves curriculum pacing, moderates mark batches within their department (Natural Sciences), and conducts pedagogical observations. Final report card publishing requires Registrar ACT-04 and Director ACT-03.
 */

export interface DepartmentHeadProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  departmentName: string;
  supervisedSubjects: string[];
  facultyCount: number;
  academicYear: string;
  authorityStatement: string;
}

export interface MarkBatchModerationItem {
  id: string;
  batchCode: string; // BATCH-2026-01
  courseTitle: string;
  gradeSection: string;
  instructorName: string;
  studentCount: number;
  averageScore: number;
  passRatePct: number;
  status: 'PENDING_MODERATION' | 'VERIFIED' | 'RETURNED_FOR_REVISION';
  submittedAt: string;
  moderatedAt?: string;
  moderatorNotes?: string;
}

export interface CurriculumSyllabusItem {
  id: string;
  syllabusCode: string; // SYL-MATH-G10
  subject: string;
  gradeLevel: string;
  totalUnits: number;
  completedUnits: number;
  coveragePct: number;
  moeFrameworkVersion: string;
  leadInstructor: string;
  status: 'ON_TRACK' | 'BEHIND_SCHEDULE' | 'REVIEW_REQUIRED';
}

export interface LessonPlanReviewItem {
  id: string;
  lessonPlanCode: string;
  instructorName: string;
  subject: string;
  gradeSection: string;
  weekNumber: number;
  topic: string;
  submittedAt: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'NEEDS_REVISION';
  feedbackNotes?: string;
}

export interface DepartmentFacultyMember {
  id: string;
  staffCode: string;
  fullName: string;
  subjectSpecialty: string;
  assignedSections: string[];
  weeklyTeachingLoad: number;
  observationScore: number;
  status: 'ACTIVE' | 'ON_LEAVE';
}

export interface DeptHeadMetrics {
  totalDepartmentStudents: number;
  pendingModerationBatches: number;
  curriculumCoverageAvgPct: number;
  activeFacultyMembers: number;
  departmentGpa: number;
  approvedLessonPlansCount: number;
}

export const INITIAL_DEPT_HEAD_PROFILE: DepartmentHeadProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  departmentName: '',
  supervisedSubjects: [],
  facultyCount: 0,
  academicYear: '',
  authorityStatement: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_MODERATION_BATCHES: MarkBatchModerationItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_CURRICULUM_SYLLABI: CurriculumSyllabusItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_LESSON_PLAN_REVIEWS: LessonPlanReviewItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_DEPARTMENT_FACULTY: DepartmentFacultyMember[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_DEPT_HEAD_METRICS: DeptHeadMetrics = {
  totalDepartmentStudents: 0,
  pendingModerationBatches: 0,
  curriculumCoverageAvgPct: 0,
  activeFacultyMembers: 0,
  departmentGpa: 0,
  approvedLessonPlansCount: 0,
}; // ZERO-MOCK: fabricated records removed
