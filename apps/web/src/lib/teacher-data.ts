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
  id: 'tch-hanna-001',
  fullName: 'Hanna Solomon Gebre',
  staffId: 'STF-TCH-001',
  roleTitle: 'Senior Secondary Mathematics Teacher',
  email: 'teacher.hanna@mafed.edu.et',
  phone: '+251 92 211 2233',
  officeLocation: 'Faculty Room 204, Secondary Science Building, Bole HQ',
  department: 'Department of Mathematics & Natural Sciences',
  qualifications: 'B.Ed. in Mathematics (Addis Ababa University), MOE Certified Senior Secondary Educator',
  assignedClasses: [
    'Grade 10-A (Mathematics)',
    'Grade 10-B (Mathematics)',
    'Grade 11-STEM (Advanced Mathematics)',
  ],
  academicYear: '2026–2027 / 2018–2019 E.C.',
  authorityStatement:
    'Full classroom authority over period attendance roll-call, assignment publication, continuous assessment grading, and lesson plan submission. Final marks require Department Head moderation approval.',
};

export const INITIAL_TIMETABLE_SLOTS: TimetableSlot[] = [
  {
    id: 'tt-01',
    dayOfWeek: 'Monday',
    periodNumber: 1,
    startTime: '08:30 AM',
    endTime: '09:15 AM',
    subject: 'Mathematics',
    gradeSection: 'Grade 10-A',
    room: 'Room 102',
  },
  {
    id: 'tt-02',
    dayOfWeek: 'Monday',
    periodNumber: 3,
    startTime: '10:20 AM',
    endTime: '11:05 AM',
    subject: 'Advanced Mathematics',
    gradeSection: 'Grade 11-STEM',
    room: 'Lab 3B',
  },
  {
    id: 'tt-03',
    dayOfWeek: 'Tuesday',
    periodNumber: 2,
    startTime: '09:20 AM',
    endTime: '10:05 AM',
    subject: 'Mathematics',
    gradeSection: 'Grade 10-B',
    room: 'Room 104',
  },
  {
    id: 'tt-04',
    dayOfWeek: 'Wednesday',
    periodNumber: 1,
    startTime: '08:30 AM',
    endTime: '09:15 AM',
    subject: 'Mathematics',
    gradeSection: 'Grade 10-A',
    room: 'Room 102',
  },
  {
    id: 'tt-05',
    dayOfWeek: 'Thursday',
    periodNumber: 4,
    startTime: '11:10 AM',
    endTime: '11:55 AM',
    subject: 'Advanced Mathematics',
    gradeSection: 'Grade 11-STEM',
    room: 'Lab 3B',
  },
  {
    id: 'tt-06',
    dayOfWeek: 'Friday',
    periodNumber: 2,
    startTime: '09:20 AM',
    endTime: '10:05 AM',
    subject: 'Mathematics',
    gradeSection: 'Grade 10-B',
    room: 'Room 104',
  },
];

export const INITIAL_ATTENDANCE_RECORDS: AttendanceRecord[] = [
  {
    id: 'att-01',
    date: '2026-11-21',
    periodNumber: 1,
    gradeSection: 'Grade 10-A',
    studentCode: 'STD-2026-0019',
    studentName: 'Dawit Alemu Haile',
    status: 'PRESENT',
  },
  {
    id: 'att-02',
    date: '2026-11-21',
    periodNumber: 1,
    gradeSection: 'Grade 10-A',
    studentCode: 'STD-2026-0042',
    studentName: 'Selamawit Tadesse',
    status: 'PRESENT',
  },
  {
    id: 'att-03',
    date: '2026-11-21',
    periodNumber: 1,
    gradeSection: 'Grade 10-A',
    studentCode: 'STD-2026-0088',
    studentName: 'Yared Getachew Bekele',
    status: 'LATE',
    remarks: 'Arrived 10 minutes into Period 1 with hall pass.',
  },
  {
    id: 'att-04',
    date: '2026-11-21',
    periodNumber: 1,
    gradeSection: 'Grade 10-A',
    studentCode: 'STD-2026-0104',
    studentName: 'Bethlehem Fikru Alemu',
    status: 'ABSENT',
    remarks: 'Unexcused absence flagged to parent portal (BR-010).',
    notifiedParent: true,
  },
];

export const INITIAL_GRADEBOOK_ENTRIES: GradebookEntry[] = [
  {
    id: 'gb-01',
    studentCode: 'STD-2026-0019',
    studentName: 'Dawit Alemu Haile',
    gradeSection: 'Grade 10-A',
    subject: 'Mathematics',
    assignmentScore: 18,
    midtermScore: 26,
    finalExamScore: 44,
    totalScore: 88,
    letterGrade: 'A',
    moderationStatus: 'DRAFT',
    lastUpdated: '2026-11-20',
  },
  {
    id: 'gb-02',
    studentCode: 'STD-2026-0042',
    studentName: 'Selamawit Tadesse',
    gradeSection: 'Grade 10-A',
    subject: 'Mathematics',
    assignmentScore: 19,
    midtermScore: 28,
    finalExamScore: 48,
    totalScore: 95,
    letterGrade: 'A+',
    moderationStatus: 'DRAFT',
    lastUpdated: '2026-11-20',
  },
  {
    id: 'gb-03',
    studentCode: 'STD-2026-0088',
    studentName: 'Yared Getachew Bekele',
    gradeSection: 'Grade 10-A',
    subject: 'Mathematics',
    assignmentScore: 14,
    midtermScore: 22,
    finalExamScore: 36,
    totalScore: 72,
    letterGrade: 'B',
    moderationStatus: 'DRAFT',
    lastUpdated: '2026-11-19',
  },
  {
    id: 'gb-04',
    studentCode: 'STD-2026-0104',
    studentName: 'Bethlehem Fikru Alemu',
    gradeSection: 'Grade 10-A',
    subject: 'Mathematics',
    assignmentScore: 17,
    midtermScore: 25,
    finalExamScore: 42,
    totalScore: 84,
    letterGrade: 'A',
    moderationStatus: 'DRAFT',
    lastUpdated: '2026-11-19',
  },
];

export const INITIAL_TEACHER_ASSIGNMENTS: TeacherAssignment[] = [
  {
    id: 'asn-01',
    assignmentCode: 'ASN-2026-M101',
    title: 'Quadratic Equations & Parabolic Modeling Problem Set',
    gradeSection: 'Grade 10-A',
    subject: 'Mathematics',
    maxScore: 20,
    dueDate: '2026-11-28',
    assignedDate: '2026-11-21',
    status: 'ACTIVE',
    submissionCount: 22,
    totalStudents: 32,
    description:
      'Solve exercises 4.1 to 4.5 from the textbook. Show all derivation steps including discriminant evaluation and graph sketches.',
  },
  {
    id: 'asn-02',
    assignmentCode: 'ASN-2026-M102',
    title: 'Differential Calculus: Rates of Change Investigation',
    gradeSection: 'Grade 11-STEM',
    subject: 'Advanced Mathematics',
    maxScore: 25,
    dueDate: '2026-12-02',
    assignedDate: '2026-11-20',
    status: 'ACTIVE',
    submissionCount: 18,
    totalStudents: 28,
    description:
      'Investigation of velocity and acceleration vectors using first and second derivatives. Complete formal written derivation.',
  },
  {
    id: 'asn-03',
    assignmentCode: 'ASN-2026-M099',
    title: 'Trigonometric Identities & Sine Rule Worksheet',
    gradeSection: 'Grade 10-B',
    subject: 'Mathematics',
    maxScore: 20,
    dueDate: '2026-11-15',
    assignedDate: '2026-11-08',
    status: 'CLOSED',
    submissionCount: 30,
    totalStudents: 30,
    description: 'Analytical proof of reciprocal and Pythagorean trigonometric identities.',
  },
];

export const INITIAL_STUDENT_SUBMISSIONS: StudentSubmission[] = [
  {
    id: 'sub-01',
    assignmentCode: 'ASN-2026-M101',
    studentCode: 'STD-2026-0019',
    studentName: 'Dawit Alemu Haile',
    submittedAt: 'Yesterday, 04:30 PM',
    fileName: 'Dawit_Quadratic_Derivation_HW4.pdf',
    status: 'GRADED',
    grade: 18,
    feedback: 'Excellent work on parabolic roots. Minor algebraic slip on question 4b.',
  },
  {
    id: 'sub-02',
    assignmentCode: 'ASN-2026-M101',
    studentCode: 'STD-2026-0042',
    studentName: 'Selamawit Tadesse',
    submittedAt: 'Today, 08:15 AM',
    fileName: 'Selamawit_Quadratics_Solutions.pdf',
    status: 'SUBMITTED',
  },
  {
    id: 'sub-03',
    assignmentCode: 'ASN-2026-M101',
    studentCode: 'STD-2026-0088',
    studentName: 'Yared Getachew Bekele',
    submittedAt: 'Today, 09:10 AM',
    fileName: 'Yared_Getachew_HW_Math10.pdf',
    status: 'SUBMITTED',
  },
];

export const INITIAL_LESSON_PLANS: LessonPlan[] = [
  {
    id: 'lp-01',
    lessonCode: 'LP-MATH-10-W12',
    weekNumber: 12,
    topic: 'Applications of Quadratic Functions in Kinematics',
    gradeSection: 'Grade 10-A & 10-B',
    learningObjectives: [
      'Model trajectory of projectile motion using vertex form f(x) = a(x-h)^2 + k',
      'Calculate maximum altitude and time-of-flight from quadratic roots',
      'Solve contextual optimization problems from Ethiopian engineering contexts',
    ],
    moeStandard: 'MOE-ETH-SEC-MATH-G10-U4.3',
    status: 'Approved',
  },
  {
    id: 'lp-02',
    lessonCode: 'LP-MATH-11-W12',
    weekNumber: 12,
    topic: 'Limits, Continuity, and Tangent Lines',
    gradeSection: 'Grade 11-STEM',
    learningObjectives: [
      'State rigorous epsilon-delta definition of limits and compute one-sided limits',
      'Apply L’Hopital’s rule to indeterminate forms 0/0 and infinity/infinity',
    ],
    moeStandard: 'MOE-ETH-SEC-MATH-G11-U2.1',
    status: 'Approved',
  },
  {
    id: 'lp-03',
    lessonCode: 'LP-MATH-10-W13',
    weekNumber: 13,
    topic: 'Exponential Growth and Financial Interest Models',
    gradeSection: 'Grade 10-A',
    learningObjectives: [
      'Derive compound interest formula A = P(1 + r/n)^nt for banking models',
      'Compare simple vs compound yield across Ethiopian banking rates',
    ],
    moeStandard: 'MOE-ETH-SEC-MATH-G10-U5.1',
    status: 'In_Progress',
  },
];

export const INITIAL_TEACHER_METRICS: TeacherMetrics = {
  totalAssignedStudents: 90,
  weeklyTeachingHours: 18,
  activeSectionsCount: 3,
  pendingAssignmentGrading: 14,
  attendanceRatePct: 96.4,
  gradebookCompletionPct: 85.0,
};
