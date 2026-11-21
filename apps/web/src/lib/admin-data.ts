/**
 * MAFED School Management System — Administrator Domain Engine & Authoritative Data Store
 * Actor: ACT-02 (System & Operational Administrator)
 * Primary Documentation References:
 * - MOD-01 (Academic Year, Calendar Structure & Term Dates: 2017 E.C.)
 * - MOD-02 (Academic Master Data: Grades 9-12, Streams, Classrooms, Subject Courses)
 * - MOD-04 (Master Timetable Matrix, Period Schedules & Facility Room Allocation)
 * - MOD-10 (Campus Facilities, Laboratories, Sports Complex & Maintenance Bookings)
 * - MOD-13 (Noticeboard Announcements, Circulars & Institutional Communication Broadcast)
 * - MOD-03 (Section Capacity Controls, Roster Balances & Class Room Assignments)
 * - MOD-12 (Institutional Assets & Equipment Issuance)
 * - MOD-14 (Keleme AI Operational & Master Timetabling Copilot)
 * - Boundary of Authority: Admin manages general operations, calendar, facility bookings, section timetables, and announcements. Grade modification is restricted to Teachers and Registrars. Fiscal transactions are restricted to Finance. Global security keys and audit logs are restricted to Super Admin (ACT-01).
 */

export interface AdminProfile {
  id: string;
  fullName: string;
  staffId: string;
  roleTitle: string;
  email: string;
  phone: string;
  officeLocation: string;
  department: string;
  academicYear: string;
  authorityStatement: string;
}

export interface MasterCourseItem {
  courseCode: string;
  title: string;
  gradeLevel: string;
  stream: 'Common' | 'Natural Science (STEM)' | 'Social Science';
  credits: number;
  weeklyPeriods: number;
  departmentLead: string;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface AcademicCalendarTerm {
  id: string;
  termCode: string;
  termName: string;
  academicYearEthiopic: string;
  academicYearGregorian: string;
  startDate: string;
  endDate: string;
  examStartDate: string;
  examEndDate: string;
  status: 'CURRENT_ACTIVE' | 'UPCOMING' | 'CONCLUDED';
  currentWeek: number;
  totalWeeks: number;
}

export interface TimetableSlotItem {
  id: string;
  sectionCode: string;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
  periodNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  instructorName: string;
  roomAllocation: string;
  status: 'CONFIRMED' | 'CONFLICT_DETECTED';
}

export interface CampusFacilityItem {
  facilityCode: string;
  facilityName: string;
  category: 'CLASSROOM' | 'STEM_LAB' | 'ICT_CENTER' | 'AUDITORIUM' | 'SPORTS_FACILITY' | 'LIBRARY';
  capacity: number;
  buildingWing: string;
  status: 'OPERATIONAL' | 'RESERVED' | 'MAINTENANCE_REQUIRED';
  currentBooking?: string;
  lastInspected: string;
}

export interface FacilityBookingItem {
  id: string;
  bookingCode: string;
  facilityCode: string;
  facilityName: string;
  requestedBy: string;
  department: string;
  purpose: string;
  eventDate: string;
  timeSlot: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'CONCLUDED';
}

export interface AnnouncementItem {
  id: string;
  announcementCode: string;
  title: string;
  content: string;
  audience: 'ALL' | 'STUDENTS' | 'PARENTS' | 'FACULTY_STAFF';
  priority: 'ROUTINE' | 'URGENT_NOTICE' | 'EMERGENCY_BROADCAST';
  publishedAt: string;
  publishedBy: string;
  pinned: boolean;
  status: 'PUBLISHED' | 'DRAFT' | 'ARCHIVED';
}

export interface AssetIssuanceItem {
  id: string;
  assetTag: string;
  assetType: 'LAPTOP' | 'LAB_EQUIPMENT' | 'PROJECTOR' | 'SECURITY_KEYSET';
  makeModel: string;
  assignedStaffId: string;
  assignedStaffName: string;
  issuedDate: string;
  condition: 'EXCELLENT' | 'GOOD' | 'INSPECTION_DUE';
  status: 'ISSUED' | 'RETURNED';
}

export interface AdminMetrics {
  totalFacilities: number;
  operationalFacilities: number;
  totalSections: number;
  currentTermWeek: number;
  publishedNoticesCount: number;
  pendingFacilityBookings: number;
  activeCoursesCount: number;
  timetableParityPct: number;
}

export const INITIAL_ADMIN_PROFILE: AdminProfile = {
  id: 'adm-almaz-001',
  fullName: 'Almaz Tadesse Bekele',
  staffId: 'STF-ADM-002',
  roleTitle: 'System & Operational Administrator',
  email: 'admin@mafed.edu.et',
  phone: '+251 91 144 5566',
  officeLocation: 'Operations Directorate Suite 102, Ground Floor, Administration Block, Bole HQ',
  department: 'General Operations & Facilities Directorate',
  academicYear: '2025/2026 Academic Year (2017 E.C.)',
  authorityStatement:
    'Administrator manages general operations, calendar, facility bookings, section timetables, and announcements. Grade modification is restricted to Teachers and Registrars. Fiscal transactions are restricted to Finance. Global security keys and audit logs are restricted to Super Admin (ACT-01).',
};

export const INITIAL_MASTER_COURSES: MasterCourseItem[] = [
  {
    courseCode: 'MTH-G11-01',
    title: 'Mathematics & Advanced Calculus',
    gradeLevel: 'Grade 11',
    stream: 'Common',
    credits: 4,
    weeklyPeriods: 5,
    departmentLead: 'Samuel Mengistu (ACT-09)',
    status: 'ACTIVE',
  },
  {
    courseCode: 'CHM-G11-02',
    title: 'Advanced Chemistry & Laboratory Analysis',
    gradeLevel: 'Grade 11',
    stream: 'Natural Science (STEM)',
    credits: 4,
    weeklyPeriods: 4,
    departmentLead: 'Dr. Getachew Kassa',
    status: 'ACTIVE',
  },
  {
    courseCode: 'PHY-G11-03',
    title: 'Applied Physics & Mechanics',
    gradeLevel: 'Grade 11',
    stream: 'Natural Science (STEM)',
    credits: 4,
    weeklyPeriods: 4,
    departmentLead: 'Mulugeta Asrat',
    status: 'ACTIVE',
  },
  {
    courseCode: 'ECN-G11-04',
    title: 'Economics & Development Policy',
    gradeLevel: 'Grade 11',
    stream: 'Social Science',
    credits: 4,
    weeklyPeriods: 4,
    departmentLead: 'Henok Alemayehu',
    status: 'ACTIVE',
  },
  {
    courseCode: 'HST-G11-05',
    title: 'Horn of Africa & World History',
    gradeLevel: 'Grade 11',
    stream: 'Social Science',
    credits: 3,
    weeklyPeriods: 3,
    departmentLead: 'Tewodros Kassaye',
    status: 'ACTIVE',
  },
  {
    courseCode: 'ENG-G11-06',
    title: 'English for Academic Communication',
    gradeLevel: 'Grade 11',
    stream: 'Common',
    credits: 3,
    weeklyPeriods: 4,
    departmentLead: 'Bethlehem Assefa (ACT-10)',
    status: 'ACTIVE',
  },
];

export const INITIAL_ACADEMIC_TERMS: AcademicCalendarTerm[] = [
  {
    id: 'term-01',
    termCode: 'TERM-2017-SEM1',
    termName: 'Semester I (Regular Session)',
    academicYearEthiopic: '2017 E.C.',
    academicYearGregorian: '2025/2026',
    startDate: '2025-09-15',
    endDate: '2026-01-30',
    examStartDate: '2026-01-15',
    examEndDate: '2026-01-26',
    status: 'CURRENT_ACTIVE',
    currentWeek: 9,
    totalWeeks: 18,
  },
  {
    id: 'term-02',
    termCode: 'TERM-2017-SEM2',
    termName: 'Semester II (Regular Session)',
    academicYearEthiopic: '2017 E.C.',
    academicYearGregorian: '2025/2026',
    startDate: '2026-02-15',
    endDate: '2026-06-30',
    examStartDate: '2026-06-12',
    examEndDate: '2026-06-25',
    status: 'UPCOMING',
    currentWeek: 0,
    totalWeeks: 18,
  },
];

export const INITIAL_CAMPUS_FACILITIES: CampusFacilityItem[] = [
  {
    facilityCode: 'LAB-STEM-01',
    facilityName: 'Advanced Chemistry Research Laboratory',
    category: 'STEM_LAB',
    capacity: 40,
    buildingWing: 'Senior Secondary Science Wing (Level 2)',
    status: 'OPERATIONAL',
    lastInspected: '2026-11-15',
  },
  {
    facilityCode: 'LAB-STEM-02',
    facilityName: 'Physics & Applied Mechanics Lab',
    category: 'STEM_LAB',
    capacity: 40,
    buildingWing: 'Senior Secondary Science Wing (Level 2)',
    status: 'OPERATIONAL',
    lastInspected: '2026-11-14',
  },
  {
    facilityCode: 'ICT-CTR-01',
    facilityName: 'Turing Computer Science & AI Center',
    category: 'ICT_CENTER',
    capacity: 45,
    buildingWing: 'Technology Innovation Block (Level 1)',
    status: 'OPERATIONAL',
    currentBooking: 'Section 11-A Programming Lab',
    lastInspected: '2026-11-18',
  },
  {
    facilityCode: 'AUD-MAIN-01',
    facilityName: 'Emperor Menelik Grand Assembly Auditorium',
    category: 'AUDITORIUM',
    capacity: 650,
    buildingWing: 'Cultural & Academic Convention Center',
    status: 'OPERATIONAL',
    currentBooking: 'Reserved: Inter-School Debate Championship',
    lastInspected: '2026-11-10',
  },
  {
    facilityCode: 'SPT-GYM-01',
    facilityName: 'Indoor Sports Arena & Gymnasium',
    category: 'SPORTS_FACILITY',
    capacity: 350,
    buildingWing: 'Athletics & Physical Education Complex',
    status: 'OPERATIONAL',
    lastInspected: '2026-11-12',
  },
  {
    facilityCode: 'LAB-STEM-03',
    facilityName: 'Biological Sciences & Microscopic Lab',
    category: 'STEM_LAB',
    capacity: 38,
    buildingWing: 'Secondary Science Wing (Level 1)',
    status: 'MAINTENANCE_REQUIRED',
    lastInspected: '2026-11-19',
  },
];

export const INITIAL_FACILITY_BOOKINGS: FacilityBookingItem[] = [
  {
    id: 'bk-001',
    bookingCode: 'BKG-2026-041',
    facilityCode: 'AUD-MAIN-01',
    facilityName: 'Emperor Menelik Grand Assembly Auditorium',
    requestedBy: 'Bethlehem Assefa (ACT-10)',
    department: 'Grade 11 Directorate',
    purpose: 'Grade 11 Model UN & Inter-Section Debate Finals',
    eventDate: '2026-11-28',
    timeSlot: '09:00 AM - 12:30 PM',
    status: 'APPROVED',
  },
  {
    id: 'bk-002',
    bookingCode: 'BKG-2026-042',
    facilityCode: 'ICT-CTR-01',
    facilityName: 'Turing Computer Science & AI Center',
    requestedBy: 'Samuel Mengistu (ACT-09)',
    department: 'Mathematics & Science Dept',
    purpose: 'National Science Olympiad Online Testing Session',
    eventDate: '2026-11-27',
    timeSlot: '02:00 PM - 04:30 PM',
    status: 'APPROVED',
  },
  {
    id: 'bk-003',
    bookingCode: 'BKG-2026-043',
    facilityCode: 'SPT-GYM-01',
    facilityName: 'Indoor Sports Arena & Gymnasium',
    requestedBy: 'Kassahun Tadesse',
    department: 'Athletics & Student Life',
    purpose: 'Inter-House Basketball Tournament Semifinals',
    eventDate: '2026-11-29',
    timeSlot: '03:00 PM - 05:30 PM',
    status: 'PENDING_APPROVAL',
  },
];

export const INITIAL_ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    id: 'ANC-001',
    announcementCode: 'ANC-2026-001',
    title: 'Midterm Examination Schedule Released for Grades 9-12 (2017 E.C.)',
    content:
      'Official standardized midterm assessment timetables for the first semester of the 2017 Ethiopian Educational Calendar have been published. All students and teaching faculty are requested to review room allocations and seating plans.',
    audience: 'ALL',
    priority: 'URGENT_NOTICE',
    publishedAt: 'Today, 08:00 AM',
    publishedBy: 'Almaz Tadesse Bekele (ACT-02)',
    pinned: true,
    status: 'PUBLISHED',
  },
  {
    id: 'ANC-002',
    announcementCode: 'ANC-2026-002',
    title: 'STEM Science Laboratory Facility Maintenance Window this Saturday',
    content:
      'Scheduled preventive maintenance, fume hood calibrations, and safety inspections will occur in the Senior Secondary Science Wing between 08:00 and 14:00 this Saturday. Laboratory access is restricted during this maintenance window.',
    audience: 'FACULTY_STAFF',
    priority: 'ROUTINE',
    publishedAt: 'Yesterday, 03:00 PM',
    publishedBy: 'Almaz Tadesse Bekele (ACT-02)',
    pinned: false,
    status: 'PUBLISHED',
  },
  {
    id: 'ANC-003',
    announcementCode: 'ANC-2026-003',
    title: 'Parent-Teacher Academic Progress Conference Registration Open',
    content:
      'Parents and legal guardians may now register their appointment slots for the upcoming Semester I Academic Progress Review. Consultation schedules are available through the MAFED Parent Portal.',
    audience: 'PARENTS',
    priority: 'ROUTINE',
    publishedAt: 'Nov 16, 10:00 AM',
    publishedBy: 'Almaz Tadesse Bekele (ACT-02)',
    pinned: true,
    status: 'PUBLISHED',
  },
];

export const INITIAL_ASSET_ISSUANCES: AssetIssuanceItem[] = [
  {
    id: 'ast-001',
    assetTag: 'AST-LTP-088',
    assetType: 'LAPTOP',
    makeModel: 'Lenovo ThinkPad T14s Gen 4 (Core i7, 32GB RAM)',
    assignedStaffId: 'STF-GRH-010',
    assignedStaffName: 'Bethlehem Assefa Tefera',
    issuedDate: '2025-09-01',
    condition: 'EXCELLENT',
    status: 'ISSUED',
  },
  {
    id: 'ast-002',
    assetTag: 'AST-PRJ-014',
    assetType: 'PROJECTOR',
    makeModel: 'Epson Laser Ultra-HD Interactive Projector',
    assignedStaffId: 'STF-DHD-009',
    assignedStaffName: 'Samuel Mengistu Wolde',
    issuedDate: '2025-09-05',
    condition: 'GOOD',
    status: 'ISSUED',
  },
  {
    id: 'ast-003',
    assetTag: 'AST-KEY-002',
    assetType: 'SECURITY_KEYSET',
    makeModel: 'Master Key Suite: Chemistry & Biology Labs B-Block',
    assignedStaffId: 'STF-TCH-004',
    assignedStaffName: 'Dr. Getachew Kassa',
    issuedDate: '2025-09-10',
    condition: 'EXCELLENT',
    status: 'ISSUED',
  },
];

export const INITIAL_ADMIN_METRICS: AdminMetrics = {
  totalFacilities: 44,
  operationalFacilities: 42,
  totalSections: 32,
  currentTermWeek: 9,
  publishedNoticesCount: 3,
  pendingFacilityBookings: 1,
  activeCoursesCount: 28,
  timetableParityPct: 100,
};
