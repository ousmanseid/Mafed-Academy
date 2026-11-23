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
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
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
  teacherName?: string;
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
  learningMaterials?: { name: string; size: string; url: string }[];
  
  // Student Submission state
  submission?: {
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
  };
}

export interface ExaminationScheduleItem {
  id: string;
  title: string;
  subjectName: string;
  examType: 'Midterm' | 'Final' | 'National Model' | 'Practical';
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
  paymentMethod: 'Telebirr' | 'CBE Birr' | 'Bank Transfer (Slip)';
  status: 'Verified' | 'Pending Verification' | 'Rejected';
  submittedAt: string;
  slipFileName?: string;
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
// AUTHORITATIVE INITIAL STUDENT DATA (KALEB PETROS YOHANNES — STD-2026-0042)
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
  campus: '',
  homeroomTeacher: '',
  homeroomTeacherEmail: '',
  guardianName: '',
  guardianPhone: '',
  guardianEmail: '',
  guardianRelation: '',
};

/** Demo fixture only. Never used by the live student portal. */
export const INITIAL_STUDENT_PROFILE: StudentProfile = {
  id: 'stu-kaleb-0042',
  studentIdNumber: 'STD-2026-0042',
  cardSerial: 'MAF-2026-0042',
  qrTokenHash: 'b4578103c8ff8e3291d900bc3141592653589793238462643383279502884197',
  fullName: 'Kaleb Fikru Alemu',
  firstName: 'Kaleb',
  middleName: 'Fikru',
  lastName: 'Alemu',
  gender: 'MALE',
  dateOfBirth: '2009-07-22',
  email: 'student.kaleb@student.mafed.edu.et',
  phone: '+251933112233',
  addressSubcity: 'Bole Sub-City, Woreda 03',
  addressCity: 'Addis Ababa, Ethiopia',
  photoUrl: '/images/gallery-step-1.jpg',
  
  grade: 'Grade 11',
  section: 'Section 11-A',
  stream: 'Natural Science STEM Stream',
  academicYear: '2026/2027 (2017 E.C.)',
  term: 'Semester I',
  enrollmentStatus: 'Active',
  campus: 'Bole Bulbula Campus (HQ)',
  homeroomTeacher: 'Rahel Desta',
  homeroomTeacherEmail: 'rahel.desta@mafed.edu.et',

  guardianName: 'Ato Fikru Alemu Haile',
  guardianPhone: '+251911998877',
  guardianEmail: 'parent.fikru@parent.mafed.edu.et',
  guardianRelation: 'Father / Primary Guardian',
};

export const INITIAL_TIMETABLE: TimetablePeriod[] = [
  // Monday
  { periodNo: 1, dayOfWeek: 'Monday', startTime: '08:30', endTime: '09:15', subjectName: 'Chemistry (STEM)', subjectCode: 'CHEM-11', teacherName: 'Kidanemariam Tesfaye', classroom: 'Science Lab 3', isLab: true },
  { periodNo: 2, dayOfWeek: 'Monday', startTime: '09:20', endTime: '10:05', subjectName: 'Physics (STEM)', subjectCode: 'PHYS-11', teacherName: 'Rahel Desta', classroom: 'Physics Lab 1', isLab: true },
  { periodNo: 3, dayOfWeek: 'Monday', startTime: '10:25', endTime: '11:10', subjectName: 'Advanced Mathematics', subjectCode: 'MATH-11', teacherName: 'Alemayehu Hailemariam', classroom: 'Room 11-A' },
  { periodNo: 4, dayOfWeek: 'Monday', startTime: '11:15', endTime: '12:00', subjectName: 'Biology (Cellular)', subjectCode: 'BIOL-11', teacherName: 'Dr. Worku Tsegaye', classroom: 'Bio Lab 2', isLab: true },
  { periodNo: 5, dayOfWeek: 'Monday', startTime: '13:00', endTime: '13:45', subjectName: 'English Language', subjectCode: 'ENG-11', teacherName: 'Kassahun Wolde', classroom: 'Room 11-A' },
  { periodNo: 6, dayOfWeek: 'Monday', startTime: '13:50', endTime: '14:35', subjectName: 'Information Technology', subjectCode: 'IT-11', teacherName: 'Henok Mulugeta', classroom: 'Computer Lab 2', isLab: true },
  { periodNo: 7, dayOfWeek: 'Monday', startTime: '14:40', endTime: '15:25', subjectName: 'Civics & Ethics', subjectCode: 'CIV-11', teacherName: 'Selamawit Bekele', classroom: 'Room 11-A' },

  // Tuesday
  { periodNo: 1, dayOfWeek: 'Tuesday', startTime: '08:30', endTime: '09:15', subjectName: 'Advanced Mathematics', subjectCode: 'MATH-11', teacherName: 'Alemayehu Hailemariam', classroom: 'Room 11-A' },
  { periodNo: 2, dayOfWeek: 'Tuesday', startTime: '09:20', endTime: '10:05', subjectName: 'Chemistry (STEM)', subjectCode: 'CHEM-11', teacherName: 'Kidanemariam Tesfaye', classroom: 'Science Lab 3', isLab: true },
  { periodNo: 3, dayOfWeek: 'Tuesday', startTime: '10:25', endTime: '11:10', subjectName: 'English Language', subjectCode: 'ENG-11', teacherName: 'Kassahun Wolde', classroom: 'Room 11-A' },
  { periodNo: 4, dayOfWeek: 'Tuesday', startTime: '11:15', endTime: '12:00', subjectName: 'Physics (STEM)', subjectCode: 'PHYS-11', teacherName: 'Rahel Desta', classroom: 'Physics Lab 1', isLab: true },
  { periodNo: 5, dayOfWeek: 'Tuesday', startTime: '13:00', endTime: '13:45', subjectName: 'Physical Education', subjectCode: 'PE-11', teacherName: 'Tariku Mengistu', classroom: 'Campus Gymnasium' },
  { periodNo: 6, dayOfWeek: 'Tuesday', startTime: '13:50', endTime: '14:35', subjectName: 'Amharic Language & Lit', subjectCode: 'AMH-11', teacherName: 'Aster Desta', classroom: 'Room 11-A' },
  { periodNo: 7, dayOfWeek: 'Tuesday', startTime: '14:40', endTime: '15:25', subjectName: 'Civics & Ethics', subjectCode: 'CIV-11', teacherName: 'Selamawit Bekele', classroom: 'Room 11-A' },

  // Wednesday
  { periodNo: 1, dayOfWeek: 'Wednesday', startTime: '08:30', endTime: '09:15', subjectName: 'Biology (Cellular)', subjectCode: 'BIOL-11', teacherName: 'Dr. Worku Tsegaye', classroom: 'Bio Lab 2', isLab: true },
  { periodNo: 2, dayOfWeek: 'Wednesday', startTime: '09:20', endTime: '10:05', subjectName: 'Advanced Mathematics', subjectCode: 'MATH-11', teacherName: 'Alemayehu Hailemariam', classroom: 'Room 11-A' },
  { periodNo: 3, dayOfWeek: 'Wednesday', startTime: '10:25', endTime: '11:10', subjectName: 'Physics (STEM)', subjectCode: 'PHYS-11', teacherName: 'Rahel Desta', classroom: 'Physics Lab 1', isLab: true },
  { periodNo: 4, dayOfWeek: 'Wednesday', startTime: '11:15', endTime: '12:00', subjectName: 'Chemistry (STEM)', subjectCode: 'CHEM-11', teacherName: 'Kidanemariam Tesfaye', classroom: 'Science Lab 3', isLab: true },
  { periodNo: 5, dayOfWeek: 'Wednesday', startTime: '13:00', endTime: '13:45', subjectName: 'Information Technology', subjectCode: 'IT-11', teacherName: 'Henok Mulugeta', classroom: 'Computer Lab 2', isLab: true },
  { periodNo: 6, dayOfWeek: 'Wednesday', startTime: '13:50', endTime: '14:35', subjectName: 'English Language', subjectCode: 'ENG-11', teacherName: 'Kassahun Wolde', classroom: 'Room 11-A' },
  { periodNo: 7, dayOfWeek: 'Wednesday', startTime: '14:40', endTime: '15:25', subjectName: 'Amharic Language & Lit', subjectCode: 'AMH-11', teacherName: 'Aster Desta', classroom: 'Room 11-A' },

  // Thursday
  { periodNo: 1, dayOfWeek: 'Thursday', startTime: '08:30', endTime: '09:15', subjectName: 'Physics (STEM)', subjectCode: 'PHYS-11', teacherName: 'Rahel Desta', classroom: 'Physics Lab 1', isLab: true },
  { periodNo: 2, dayOfWeek: 'Thursday', startTime: '09:20', endTime: '10:05', subjectName: 'Biology (Cellular)', subjectCode: 'BIOL-11', teacherName: 'Dr. Worku Tsegaye', classroom: 'Bio Lab 2', isLab: true },
  { periodNo: 3, dayOfWeek: 'Thursday', startTime: '10:25', endTime: '11:10', subjectName: 'Chemistry (STEM)', subjectCode: 'CHEM-11', teacherName: 'Kidanemariam Tesfaye', classroom: 'Science Lab 3', isLab: true },
  { periodNo: 4, dayOfWeek: 'Thursday', startTime: '11:15', endTime: '12:00', subjectName: 'Advanced Mathematics', subjectCode: 'MATH-11', teacherName: 'Alemayehu Hailemariam', classroom: 'Room 11-A' },
  { periodNo: 5, dayOfWeek: 'Thursday', startTime: '13:00', endTime: '13:45', subjectName: 'English Language', subjectCode: 'ENG-11', teacherName: 'Kassahun Wolde', classroom: 'Room 11-A' },
  { periodNo: 6, dayOfWeek: 'Thursday', startTime: '13:50', endTime: '14:35', subjectName: 'Information Technology', subjectCode: 'IT-11', teacherName: 'Henok Mulugeta', classroom: 'Computer Lab 2', isLab: true },
  { periodNo: 7, dayOfWeek: 'Thursday', startTime: '14:40', endTime: '15:25', subjectName: 'Study Hall & Peer Tutoring', subjectCode: 'TUT-11', teacherName: 'Rahel Desta', classroom: 'Library Hall' },

  // Friday
  { periodNo: 1, dayOfWeek: 'Friday', startTime: '08:30', endTime: '09:15', subjectName: 'Advanced Mathematics', subjectCode: 'MATH-11', teacherName: 'Alemayehu Hailemariam', classroom: 'Room 11-A' },
  { periodNo: 2, dayOfWeek: 'Friday', startTime: '09:20', endTime: '10:05', subjectName: 'Chemistry (STEM)', subjectCode: 'CHEM-11', teacherName: 'Kidanemariam Tesfaye', classroom: 'Science Lab 3', isLab: true },
  { periodNo: 3, dayOfWeek: 'Friday', startTime: '10:25', endTime: '11:10', subjectName: 'Biology (Cellular)', subjectCode: 'BIOL-11', teacherName: 'Dr. Worku Tsegaye', classroom: 'Bio Lab 2', isLab: true },
  { periodNo: 4, dayOfWeek: 'Friday', startTime: '11:15', endTime: '12:00', subjectName: 'Physics (STEM)', subjectCode: 'PHYS-11', teacherName: 'Rahel Desta', classroom: 'Physics Lab 1', isLab: true },
  { periodNo: 5, dayOfWeek: 'Friday', startTime: '13:00', endTime: '13:45', subjectName: 'Civics & Ethics', subjectCode: 'CIV-11', teacherName: 'Selamawit Bekele', classroom: 'Room 11-A' },
  { periodNo: 6, dayOfWeek: 'Friday', startTime: '13:50', endTime: '14:35', subjectName: 'English Language', subjectCode: 'ENG-11', teacherName: 'Kassahun Wolde', classroom: 'Room 11-A' },
  { periodNo: 7, dayOfWeek: 'Friday', startTime: '14:40', endTime: '15:25', subjectName: 'School Assembly & Mentorship', subjectCode: 'ASM-11', teacherName: 'Dr. Girma Haile', classroom: 'Auditorium' },
];

export const INITIAL_ATTENDANCE_RECORDS: AttendanceRecordItem[] = [
  { id: 'att-01', attendanceDate: '2026-11-20', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-02', attendanceDate: '2026-11-19', dayOfWeek: 'Thursday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-03', attendanceDate: '2026-11-18', dayOfWeek: 'Wednesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-04', attendanceDate: '2026-11-17', dayOfWeek: 'Tuesday', sessionType: 'Morning', status: 'Late', recordedByTeacher: 'Rahel Desta', explanationSubmitted: true, explanationText: 'Heavy rain traffic along Bole Bulbula main corridor.', explanationStatus: 'Approved', explanationDate: '2026-11-17' },
  { id: 'att-05', attendanceDate: '2026-11-14', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-06', attendanceDate: '2026-11-13', dayOfWeek: 'Thursday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-07', attendanceDate: '2026-11-12', dayOfWeek: 'Wednesday', sessionType: 'Full Day', status: 'AbsentExcused', recordedByTeacher: 'Rahel Desta', explanationSubmitted: true, explanationText: 'Official medical appointment at Hayat Hospital. Physician note submitted to Registrar.', explanationStatus: 'Approved', explanationDate: '2026-11-11', evidenceFileName: 'Hayat_Clinic_Certificate.pdf' },
  { id: 'att-08', attendanceDate: '2026-11-11', dayOfWeek: 'Tuesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-09', attendanceDate: '2026-11-10', dayOfWeek: 'Monday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-10', attendanceDate: '2026-11-07', dayOfWeek: 'Friday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-11', attendanceDate: '2026-11-06', dayOfWeek: 'Thursday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-12', attendanceDate: '2026-11-05', dayOfWeek: 'Wednesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-13', attendanceDate: '2026-11-04', dayOfWeek: 'Tuesday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
  { id: 'att-14', attendanceDate: '2026-11-03', dayOfWeek: 'Monday', sessionType: 'Full Day', status: 'Present', recordedByTeacher: 'Rahel Desta' },
];

export const INITIAL_ASSIGNMENTS: AssignmentItem[] = [
  {
    id: 'asg-01',
    subjectName: 'Chemistry (STEM)',
    title: 'Lab Report: Redox Titration & Stoichiometric Analysis',
    instructions: 'Submit a comprehensive lab report covering your experimental data from Monday titration lab. Include balanced half-reactions, percentage error calculation, and answer discussion questions 1–5.',
    teacherName: 'Kidanemariam Tesfaye',
    assignedDate: '2026-11-16',
    dueDate: '2026-11-23T23:59:00',
    maxScore: 20,
    allowLate: true,
    status: 'Published',
    learningMaterials: [
      { name: 'Titration_Guide_G11.pdf', size: '2.4 MB', url: '#' },
      { name: 'Redox_Calculations_Template.xlsx', size: '420 KB', url: '#' },
    ],
  },
  {
    id: 'asg-02',
    subjectName: 'Advanced Mathematics',
    title: 'Problem Set 4: Trigonometric Identities & Polar Coordinates',
    instructions: 'Complete exercises 4.2 to 4.5 in Section 4 of the Ethiopian National Curriculum Grade 11 textbook. Show step-by-step mathematical proofs for trigonometric transformations.',
    teacherName: 'Alemayehu Hailemariam',
    assignedDate: '2026-11-17',
    dueDate: '2026-11-24T18:00:00',
    maxScore: 20,
    allowLate: false,
    status: 'Published',
  },
  {
    id: 'asg-03',
    subjectName: 'Physics (STEM)',
    title: 'Electromagnetic Induction & Faraday Law Investigation',
    instructions: 'Investigate induced electromotive force using the PhET Faraday simulation tool. Record voltmeter readings across 4 varying coil turn frequencies and plot the voltage curve.',
    teacherName: 'Rahel Desta',
    assignedDate: '2026-11-10',
    dueDate: '2026-11-17T23:59:00',
    maxScore: 20,
    allowLate: true,
    status: 'Published',
    submission: {
      versionNo: 1,
      submittedAt: '2026-11-16T19:40:00',
      isLate: false,
      fileName: 'Kaleb_Physics_Faraday_Lab.pdf',
      fileSize: '1.8 MB',
      notes: 'Completed all 4 coil simulation runs with graph curves attached.',
      status: 'Graded',
      score: 19,
      teacherFeedback: 'Outstanding analytical precision. Graph plotting and Lenz law deductions are mathematically sound.',
      gradedAt: '2026-11-18',
    },
  },
  {
    id: 'asg-04',
    subjectName: 'English Language',
    title: 'Expository Essay: Climate Resilience in the Horn of Africa',
    instructions: 'Write a 750–1000 word formal argumentative essay analyzing modern water conservation techniques and agricultural sustainability in Ethiopia.',
    teacherName: 'Kassahun Wolde',
    assignedDate: '2026-11-08',
    dueDate: '2026-11-15T23:59:00',
    maxScore: 20,
    allowLate: false,
    status: 'Closed',
    submission: {
      versionNo: 1,
      submittedAt: '2026-11-14T21:15:00',
      isLate: false,
      fileName: 'Kaleb_Alemu_Climate_Essay_Final.docx',
      fileSize: '340 KB',
      status: 'Graded',
      score: 18,
      teacherFeedback: 'Strong thesis and mature rhetorical transitions. Excellent integration of Ethiopian geographic facts.',
      gradedAt: '2026-11-16',
    },
  },
  {
    id: 'asg-05',
    subjectName: 'Information Technology',
    title: 'Python Algorithm: Student Gradebook Class Implementation',
    instructions: 'Implement an Object-Oriented Python script defining a Student and Gradebook class. Support adding student marks, computing weighted GPAs, and handling input exceptions gracefully.',
    teacherName: 'Henok Mulugeta',
    assignedDate: '2026-11-18',
    dueDate: '2026-11-26T23:59:00',
    maxScore: 20,
    allowLate: true,
    status: 'Published',
  },
];

export const INITIAL_EXAMINATIONS: ExaminationScheduleItem[] = [
  {
    id: 'exam-01',
    title: 'Semester I Mid-Term Examination',
    subjectName: 'Chemistry (STEM)',
    examType: 'Midterm',
    date: '2026-12-08',
    startTime: '09:00',
    durationMinutes: 90,
    classroomVenue: 'Main Exam Hall B (Seat 42)',
    maxMarks: 30,
    instructions: 'Periodic table and non-programmable scientific calculator permitted. Closed book.',
    isPublished: true,
  },
  {
    id: 'exam-02',
    title: 'Semester I Mid-Term Examination',
    subjectName: 'Physics (STEM)',
    examType: 'Midterm',
    date: '2026-12-09',
    startTime: '09:00',
    durationMinutes: 90,
    classroomVenue: 'Main Exam Hall B (Seat 42)',
    maxMarks: 30,
    instructions: 'Physical constant tables provided. Scientific calculator permitted.',
    isPublished: true,
  },
  {
    id: 'exam-03',
    title: 'Semester I Mid-Term Examination',
    subjectName: 'Advanced Mathematics',
    examType: 'Midterm',
    date: '2026-12-10',
    startTime: '09:00',
    durationMinutes: 120,
    classroomVenue: 'Main Exam Hall B (Seat 42)',
    maxMarks: 30,
    instructions: 'Geometric instruments allowed. Calculators not permitted for section A.',
    isPublished: true,
  },
  {
    id: 'exam-04',
    title: 'Semester I Mid-Term Examination',
    subjectName: 'Biology (Cellular)',
    examType: 'Midterm',
    date: '2026-12-11',
    startTime: '09:00',
    durationMinutes: 90,
    classroomVenue: 'Main Exam Hall B (Seat 42)',
    maxMarks: 30,
    instructions: 'Section A multiple choice (OMR) and Section B structured diagrams.',
    isPublished: true,
  },
  {
    id: 'exam-05',
    title: 'Semester I Mid-Term Examination',
    subjectName: 'English Language',
    examType: 'Midterm',
    date: '2026-12-12',
    startTime: '09:00',
    durationMinutes: 90,
    classroomVenue: 'Main Exam Hall B (Seat 42)',
    maxMarks: 30,
    instructions: 'Reading comprehension, grammar mechanics, and formal paragraph writing.',
    isPublished: true,
  },
];

export const INITIAL_PUBLISHED_RESULTS: PublishedResultItem[] = [
  {
    id: 'res-01',
    subjectName: 'Chemistry (STEM)',
    subjectCode: 'CHEM-11',
    teacherName: 'Kidanemariam Tesfaye',
    credits: 4,
    assignmentScore: 18,
    midtermScore: 26,
    finalExamScore: 44,
    totalScore: 88,
    letterGrade: 'A',
    gpaPoint: 4.0,
    publishedDate: '2026-11-15',
    status: 'Published',
  },
  {
    id: 'res-02',
    subjectName: 'Physics (STEM)',
    subjectCode: 'PHYS-11',
    teacherName: 'Rahel Desta',
    credits: 4,
    assignmentScore: 19,
    midtermScore: 28,
    finalExamScore: 45,
    totalScore: 92,
    letterGrade: 'A+',
    gpaPoint: 4.0,
    publishedDate: '2026-11-15',
    status: 'Published',
  },
  {
    id: 'res-03',
    subjectName: 'Advanced Mathematics',
    subjectCode: 'MATH-11',
    teacherName: 'Alemayehu Hailemariam',
    credits: 5,
    assignmentScore: 17,
    midtermScore: 24,
    finalExamScore: 41,
    totalScore: 82,
    letterGrade: 'B+',
    gpaPoint: 3.5,
    publishedDate: '2026-11-15',
    status: 'Published',
  },
  {
    id: 'res-04',
    subjectName: 'Biology (Cellular)',
    subjectCode: 'BIOL-11',
    teacherName: 'Dr. Worku Tsegaye',
    credits: 4,
    assignmentScore: 18,
    midtermScore: 27,
    finalExamScore: 43,
    totalScore: 88,
    letterGrade: 'A',
    gpaPoint: 4.0,
    publishedDate: '2026-11-15',
    status: 'Published',
  },
  {
    id: 'res-05',
    subjectName: 'English Language',
    subjectCode: 'ENG-11',
    teacherName: 'Kassahun Wolde',
    credits: 3,
    assignmentScore: 18,
    midtermScore: 27,
    finalExamScore: 45,
    totalScore: 90,
    letterGrade: 'A',
    gpaPoint: 4.0,
    publishedDate: '2026-11-15',
    status: 'Published',
  },
  {
    id: 'res-06',
    subjectName: 'Information Technology',
    subjectCode: 'IT-11',
    teacherName: 'Henok Mulugeta',
    credits: 3,
    assignmentScore: 20,
    midtermScore: 29,
    finalExamScore: 46,
    totalScore: 95,
    letterGrade: 'A+',
    gpaPoint: 4.0,
    publishedDate: '2026-11-15',
    status: 'Published',
  },
  {
    id: 'res-07',
    subjectName: 'Civics & Ethics',
    subjectCode: 'CIV-11',
    teacherName: 'Selamawit Bekele',
    credits: 2,
    assignmentScore: 17,
    midtermScore: 25,
    finalExamScore: 42,
    totalScore: 84,
    letterGrade: 'B+',
    gpaPoint: 3.5,
    publishedDate: '2026-11-15',
    status: 'Published',
  },
];

export const INITIAL_MONTHLY_OBLIGATIONS: MonthlyFeeObligation[] = [
  { periodNo: 1, periodLabel: 'Month 1 (Meskerem)', dueDate: '2026-09-10', amountDueEtb: 4000.0, amountAllocatedEtb: 4000.0, status: 'Paid', receiptNumber: 'RCT-2026-0042', paidDate: '2026-09-08' },
  { periodNo: 2, periodLabel: 'Month 2 (Tikimt)', dueDate: '2026-10-10', amountDueEtb: 4000.0, amountAllocatedEtb: 4000.0, status: 'Paid', receiptNumber: 'RCT-2026-0189', paidDate: '2026-10-09' },
  { periodNo: 3, periodLabel: 'Month 3 (Hidar)', dueDate: '2026-11-10', amountDueEtb: 4000.0, amountAllocatedEtb: 4000.0, status: 'Paid', receiptNumber: 'RCT-2026-0312', paidDate: '2026-11-05' },
  { periodNo: 4, periodLabel: 'Month 4 (Tahsas)', dueDate: '2026-12-10', amountDueEtb: 4000.0, amountAllocatedEtb: 4000.0, status: 'Paid', receiptNumber: 'RCT-2026-0455', paidDate: '2026-11-20' },
  { periodNo: 5, periodLabel: 'Month 5 (Tir)', dueDate: '2027-01-10', amountDueEtb: 4000.0, amountAllocatedEtb: 4000.0, status: 'Paid', receiptNumber: 'RCT-2026-0456', paidDate: '2026-11-20' },
  { periodNo: 6, periodLabel: 'Month 6 (Yakatit)', dueDate: '2027-02-10', amountDueEtb: 4000.0, amountAllocatedEtb: 4000.0, status: 'Paid', receiptNumber: 'RCT-2026-0457', paidDate: '2026-11-20' },
  { periodNo: 7, periodLabel: 'Month 7 (Megabit)', dueDate: '2027-03-10', amountDueEtb: 4000.0, amountAllocatedEtb: 0.0, status: 'Upcoming' },
  { periodNo: 8, periodLabel: 'Month 8 (Miazia)', dueDate: '2027-04-10', amountDueEtb: 4000.0, amountAllocatedEtb: 0.0, status: 'Upcoming' },
  { periodNo: 9, periodLabel: 'Month 9 (Ginbot)', dueDate: '2027-05-10', amountDueEtb: 4000.0, amountAllocatedEtb: 0.0, status: 'Upcoming' },
  { periodNo: 10, periodLabel: 'Month 10 (Sene)', dueDate: '2027-06-10', amountDueEtb: 4000.0, amountAllocatedEtb: 0.0, status: 'Upcoming' },
];

export const INITIAL_PAYMENT_TRANSACTIONS: PaymentTransaction[] = [
  { id: 'pay-01', transactionReference: 'CBE-FT2632009841', periodLabel: 'Months 4, 5 & 6 (Tahsas, Tir, Yakatit)', amountEtb: 12000.0, paymentMethod: 'Bank Transfer (Slip)', status: 'Verified', submittedAt: '2026-11-19T14:30:00', slipFileName: 'CBE_Deposit_Slip_FT2632009841.pdf', receiptNumber: 'RCT-2026-0455', verifiedAt: '2026-11-20' },
  { id: 'pay-02', transactionReference: 'TB-9821447812', periodLabel: 'Month 3 (Hidar)', amountEtb: 4000.0, paymentMethod: 'Telebirr', status: 'Verified', submittedAt: '2026-11-05T09:12:00', receiptNumber: 'RCT-2026-0312', verifiedAt: '2026-11-05' },
  { id: 'pay-03', transactionReference: 'TB-8910023412', periodLabel: 'Month 2 (Tikimt)', amountEtb: 4000.0, paymentMethod: 'Telebirr', status: 'Verified', submittedAt: '2026-10-09T11:45:00', receiptNumber: 'RCT-2026-0189', verifiedAt: '2026-10-09' },
  { id: 'pay-04', transactionReference: 'CBE-FT2625101188', periodLabel: 'Month 1 (Meskerem)', amountEtb: 4000.0, paymentMethod: 'Bank Transfer (Slip)', status: 'Verified', submittedAt: '2026-09-08T16:20:00', slipFileName: 'CBE_Deposit_Meskerem.pdf', receiptNumber: 'RCT-2026-0042', verifiedAt: '2026-09-08' },
];

export const INITIAL_STUDENT_ANNOUNCEMENTS: StudentAnnouncementItem[] = [
  {
    id: 'sann-01',
    title: 'STEM Science Fair & Robotics Tournament Registration Open',
    titleAmharic: 'የሳይንስ እና የሮቦቲክስ ውድድር ምዝገባ ተጀመረ',
    category: 'Event',
    publishedAt: '2026-11-19',
    content: 'All Grade 11 & 12 Natural Science scholars are invited to submit project abstracts for the upcoming inter-campus Science Fair. Categories include Environmental Engineering, Applied Robotics, and Bio-Chemistry.',
    contentAmharic: 'የተፈጥሮ ሳይንስ ተማሪዎች ለሳይንስ ኤግዚቢሽን እና የሮቦቲክስ ውድድር የፕሮጀክት ሀሳቦቻቸውን እንዲያስገቡ ተጋብዘዋል።',
    publisherName: 'Science Dept · Kidanemariam Tesfaye',
    isPinned: true,
  },
  {
    id: 'sann-02',
    title: 'Semester I Mid-Term Examination Timetable Finalized',
    titleAmharic: 'የመጀመሪያ ወሰነ ትምህርት የከፊል ፈተና የጊዜ ሰሌዳ ይፋ ሆነ',
    category: 'Examination',
    publishedAt: '2026-11-18',
    content: 'The official MoE accredited midterm examination timetable for secondary grades has been finalized. Assessments will commence on Tahsas 1, 2017 E.C. (Dec 8, 2026). Ensure digital ID cards are active.',
    contentAmharic: 'የመጀመሪያ ወሰነ ትምህርት የከፊል ፈተና ታህሳስ 1 ይጀምራል። ሁሉም ተማሪዎች ዲጂታል መታወቂያቸውን ይዘው መገኘት አለባቸው።',
    publisherName: 'Academic Directorate · Dr. Girma Haile',
    isPinned: true,
  },
  {
    id: 'sann-03',
    title: 'Senior High School Digital Library Access Extended',
    titleAmharic: 'የዲጂታል ቤተ-መጽሐፍት አገልግሎት ሰዓት ተራዘመ',
    category: 'Academic',
    publishedAt: '2026-11-12',
    content: 'Students preparing for national matriculation models can now access high-speed internet research terminals and digital archive books until 5:30 PM on weekdays.',
    publisherName: 'School Librarian · Aster Desta',
  },
];

export const INITIAL_STUDENT_NOTIFICATIONS: StudentNotificationItem[] = [
  { id: 'notif-01', title: 'New Assignment Posted', message: 'Chemistry (STEM): Redox Titration & Stoichiometric Analysis due Nov 23.', category: 'ASSIGNMENT', timestamp: '2 hours ago', isRead: false, actionUrl: '/student/assignments' },
  { id: 'notif-02', title: 'Mark Published', message: 'Physics (STEM) Faraday Law Lab marked: 19/20 (A+).', category: 'RESULT', timestamp: 'Yesterday', isRead: false, actionUrl: '/student/results' },
  { id: 'notif-03', title: 'Absence Explanation Approved', message: 'Your Nov 12 clinic visit explanation was approved by Registrar.', category: 'ATTENDANCE', timestamp: 'Nov 17', isRead: true, actionUrl: '/student/attendance' },
  { id: 'notif-04', title: 'Payment Reconciled', message: 'Tuition receipt RCT-2026-0455 for Months 4, 5 & 6 issued.', category: 'FINANCE', timestamp: 'Nov 20', isRead: true, actionUrl: '/student/finance' },
  { id: 'notif-05', title: 'Mid-Term Exam Schedule', message: 'Hall venue seat allocated for Hall B Seat 42.', category: 'EXAMINATION', timestamp: 'Nov 18', isRead: true, actionUrl: '/student/examinations' },
];

export const INITIAL_SERVICE_REQUESTS: ServiceRequestItem[] = [
  {
    id: 'req-01',
    ticketNumber: 'REQ-2026-0142',
    category: 'Document Request',
    priority: 'MEDIUM',
    subject: 'Official High School Transcript for US Embassy EducationUSA',
    description: 'Requesting an officially stamped English language academic transcript covering Grade 9 and Grade 10 results for university counseling presentation.',
    status: 'In Progress',
    assignedOffice: 'Registrar Office · Meseret Berhanu',
    submittedAt: '2026-11-17T11:20:00',
    updatedAt: '2026-11-19T15:10:00',
    comments: [
      { id: 'c-01', authorName: 'Kaleb Fikru Alemu', authorRole: 'Student', body: 'Attaching my scanned national Grade 8 certificate for verification.', createdAt: '2026-11-17T11:20:00' },
      { id: 'c-02', authorName: 'Meseret Berhanu', authorRole: 'Registrar', body: 'Request received. Official seal dossier is being printed and will be available for pickup Thursday afternoon.', createdAt: '2026-11-19T15:10:00' },
    ],
  },
  {
    id: 'req-02',
    ticketNumber: 'REQ-2026-0098',
    category: 'Attendance Correction',
    priority: 'LOW',
    subject: 'Nov 17 Morning Assembly Bus Delay Inquiry',
    description: 'The school bus on Bole route arrived 15 minutes late due to road construction, causing 3 students to be marked late.',
    status: 'Resolved',
    assignedOffice: 'Discipline & Attendance · Rahel Desta',
    submittedAt: '2026-11-17T10:15:00',
    updatedAt: '2026-11-17T16:00:00',
    comments: [
      { id: 'c-03', authorName: 'Kaleb Fikru Alemu', authorRole: 'Student', body: 'Transport route coordinator driver confirmed the delay.', createdAt: '2026-11-17T10:15:00' },
      { id: 'c-04', authorName: 'Rahel Desta', authorRole: 'Homeroom Teacher', body: 'Confirmed with transport logs. Status adjusted to Excused Late.', createdAt: '2026-11-17T16:00:00' },
    ],
  },
];
