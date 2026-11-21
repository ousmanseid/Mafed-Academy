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
  id: 'dhd-samuel-001',
  fullName: 'Samuel Mengistu Wolde',
  staffId: 'STF-DHD-009',
  roleTitle: 'Head, Department of Mathematics & Natural Sciences',
  email: 'depthead.samuel@mafed.edu.et',
  phone: '+251 92 222 3344',
  officeLocation: 'Faculty Leadership Suite 301, Secondary Science Wing, Bole HQ',
  departmentName: 'Department of Mathematics & Natural Sciences',
  supervisedSubjects: [
    'Mathematics & Advanced Calculus',
    'Physics & Applied Mechanics',
    'Chemistry & Organic Synthesis',
    'Biology & Cellular Genetics',
  ],
  facultyCount: 14,
  academicYear: '2026–2027 / 2018–2019 E.C.',
  authorityStatement:
    'Academic oversight over curriculum pacing, weekly lesson plan quality, faculty peer observations, and statistical mark batch moderation for Natural Sciences & STEM disciplines.',
};

export const INITIAL_MODERATION_BATCHES: MarkBatchModerationItem[] = [
  {
    id: 'BATCH-2026-01',
    batchCode: 'BATCH-2026-01',
    courseTitle: 'Grade 11 Chemistry (Advanced Organic)',
    gradeSection: 'Grade 11-A',
    instructorName: 'Kidanemariam Tesfaye (TCH-004)',
    studentCount: 38,
    averageScore: 82.4,
    passRatePct: 94.7,
    submittedAt: 'Today, 10:00 AM',
    status: 'PENDING_MODERATION',
  },
  {
    id: 'BATCH-2026-02',
    batchCode: 'BATCH-2026-02',
    courseTitle: 'Grade 11 Chemistry (Advanced Organic)',
    gradeSection: 'Grade 11-B',
    instructorName: 'Kidanemariam Tesfaye (TCH-004)',
    studentCount: 37,
    averageScore: 80.8,
    passRatePct: 91.9,
    submittedAt: 'Today, 10:15 AM',
    status: 'PENDING_MODERATION',
  },
  {
    id: 'BATCH-2026-03',
    batchCode: 'BATCH-2026-03',
    courseTitle: 'Grade 10 Mathematics (Quadratic Modeling)',
    gradeSection: 'Grade 10-A',
    instructorName: 'Hanna Solomon Gebre (TCH-001)',
    studentCount: 32,
    averageScore: 85.0,
    passRatePct: 96.8,
    submittedAt: 'Yesterday, 04:30 PM',
    status: 'VERIFIED',
    moderatedAt: 'Yesterday, 05:15 PM',
    moderatorNotes: 'Normal Gaussian score distribution. CA formative tasks comply with 20% weighting.',
  },
  {
    id: 'BATCH-2026-04',
    batchCode: 'BATCH-2026-04',
    courseTitle: 'Grade 10 General Science (Physics Mechanics)',
    gradeSection: 'Grade 10-B',
    instructorName: 'Rahel Desta (TCH-002)',
    studentCount: 40,
    averageScore: 78.5,
    passRatePct: 87.5,
    submittedAt: 'Yesterday, 03:30 PM',
    status: 'VERIFIED',
    moderatedAt: 'Yesterday, 04:00 PM',
    moderatorNotes: 'Laboratory assessment weights checked against MOE standard.',
  },
];

export const INITIAL_CURRICULUM_SYLLABI: CurriculumSyllabusItem[] = [
  {
    id: 'syl-01',
    syllabusCode: 'SYL-MATH-G10',
    subject: 'Mathematics',
    gradeLevel: 'Grade 10',
    totalUnits: 8,
    completedUnits: 4,
    coveragePct: 50.0,
    moeFrameworkVersion: 'MOE-ETH-SEC-2024-V2',
    leadInstructor: 'Hanna Solomon Gebre',
    status: 'ON_TRACK',
  },
  {
    id: 'syl-02',
    syllabusCode: 'SYL-PHY-G11',
    subject: 'Physics',
    gradeLevel: 'Grade 11-STEM',
    totalUnits: 10,
    completedUnits: 5,
    coveragePct: 50.0,
    moeFrameworkVersion: 'MOE-ETH-SEC-2024-V2',
    leadInstructor: 'Tewodros Assefa',
    status: 'ON_TRACK',
  },
  {
    id: 'syl-03',
    syllabusCode: 'SYL-CHEM-G11',
    subject: 'Chemistry',
    gradeLevel: 'Grade 11-STEM',
    totalUnits: 9,
    completedUnits: 3,
    coveragePct: 33,
    moeFrameworkVersion: 'MOE-ETH-SEC-2024-V2',
    leadInstructor: 'Kidanemariam Tesfaye',
    status: 'BEHIND_SCHEDULE',
  },
  {
    id: 'syl-04',
    syllabusCode: 'SYL-BIO-G10',
    subject: 'Biology',
    gradeLevel: 'Grade 10',
    totalUnits: 7,
    completedUnits: 4,
    coveragePct: 57,
    moeFrameworkVersion: 'MOE-ETH-SEC-2024-V2',
    leadInstructor: 'Rahel Desta',
    status: 'ON_TRACK',
  },
];

export const INITIAL_LESSON_PLAN_REVIEWS: LessonPlanReviewItem[] = [
  {
    id: 'lpr-01',
    lessonPlanCode: 'LP-MATH-G10-W12',
    instructorName: 'Hanna Solomon Gebre',
    subject: 'Mathematics',
    gradeSection: 'Grade 10-A',
    weekNumber: 12,
    topic: 'Applications of Quadratic Functions in Kinematics',
    submittedAt: 'Today, 09:00 AM',
    status: 'APPROVED',
    feedbackNotes: 'Exemplary contextual word problems connecting physics velocity to quadratic vertex.',
  },
  {
    id: 'lpr-02',
    lessonPlanCode: 'LP-CHEM-G11-W12',
    instructorName: 'Kidanemariam Tesfaye',
    subject: 'Chemistry',
    gradeSection: 'Grade 11-A',
    weekNumber: 12,
    topic: 'Stereochemistry and Enantiomers Laboratory Synthesis',
    submittedAt: 'Today, 11:30 AM',
    status: 'PENDING_REVIEW',
  },
  {
    id: 'lpr-03',
    lessonPlanCode: 'LP-PHY-G11-W12',
    instructorName: 'Tewodros Assefa',
    subject: 'Physics',
    gradeSection: 'Grade 11-STEM',
    weekNumber: 12,
    topic: 'Rotational Dynamics and Moment of Inertia',
    submittedAt: 'Yesterday, 02:15 PM',
    status: 'APPROVED',
    feedbackNotes: 'Laboratory safety precautions appropriately highlighted.',
  },
];

export const INITIAL_DEPARTMENT_FACULTY: DepartmentFacultyMember[] = [
  {
    id: 'fac-01',
    staffCode: 'STF-TCH-001',
    fullName: 'Hanna Solomon Gebre',
    subjectSpecialty: 'Senior Secondary Mathematics',
    assignedSections: ['Grade 10-A', 'Grade 10-B', 'Grade 11-STEM'],
    weeklyTeachingLoad: 18,
    observationScore: 94,
    status: 'ACTIVE',
  },
  {
    id: 'fac-02',
    staffCode: 'STF-TCH-002',
    fullName: 'Rahel Desta Wolde',
    subjectSpecialty: 'Secondary Biology & Ecology',
    assignedSections: ['Grade 9-A', 'Grade 10-A', 'Grade 10-B'],
    weeklyTeachingLoad: 16,
    observationScore: 91,
    status: 'ACTIVE',
  },
  {
    id: 'fac-03',
    staffCode: 'STF-TCH-003',
    fullName: 'Tewodros Assefa Haile',
    subjectSpecialty: 'Secondary Physics & Mechanics',
    assignedSections: ['Grade 11-STEM', 'Grade 12-STEM'],
    weeklyTeachingLoad: 18,
    observationScore: 89,
    status: 'ACTIVE',
  },
  {
    id: 'fac-04',
    staffCode: 'STF-TCH-004',
    fullName: 'Kidanemariam Tesfaye',
    subjectSpecialty: 'Secondary Chemistry & Biochemistry',
    assignedSections: ['Grade 11-A', 'Grade 11-B'],
    weeklyTeachingLoad: 14,
    observationScore: 86,
    status: 'ACTIVE',
  },
];

export const INITIAL_DEPT_HEAD_METRICS: DeptHeadMetrics = {
  totalDepartmentStudents: 412,
  pendingModerationBatches: 2,
  curriculumCoverageAvgPct: 47.6,
  activeFacultyMembers: 14,
  departmentGpa: 3.42,
  approvedLessonPlansCount: 48,
};
