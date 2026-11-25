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
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  department: '',
  academicYear: '',
  authorityStatement: '',
}; // ZERO-MOCK: fabricated records removed

export const INITIAL_MASTER_COURSES: MasterCourseItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ACADEMIC_TERMS: AcademicCalendarTerm[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_CAMPUS_FACILITIES: CampusFacilityItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_FACILITY_BOOKINGS: FacilityBookingItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ANNOUNCEMENTS: AnnouncementItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ASSET_ISSUANCES: AssetIssuanceItem[] = []; // ZERO-MOCK: fabricated records removed

export const INITIAL_ADMIN_METRICS: AdminMetrics = {
  totalFacilities: 0,
  operationalFacilities: 0,
  totalSections: 0,
  currentTermWeek: 0,
  publishedNoticesCount: 0,
  pendingFacilityBookings: 0,
  activeCoursesCount: 0,
  timetableParityPct: 0,
}; // ZERO-MOCK: fabricated records removed
