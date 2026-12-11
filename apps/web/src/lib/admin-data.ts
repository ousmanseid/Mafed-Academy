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

/** Subject from GET /academics/subjects. */
export interface MasterCourseItem {
  id: string;
  courseCode: string;
  title: string;
  department: string;
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/** Term of the current academic year from GET /academics/years/current. */
export interface AcademicCalendarTerm {
  id: string;
  name: string;
  sequenceNo: number;
  startDate: string;
  endDate: string;
  academicYear: string;
  /** Derived from today's date against the term's start/end dates. */
  status: 'CURRENT' | 'UPCOMING' | 'CONCLUDED';
}

/** Section from GET /academics/sections (occupied = active enrollments). */
export interface SectionRosterItem {
  id: string;
  name: string;
  gradeName: string;
  gradeNumber: number | null;
  streamName: string;
  academicYear: string;
  capacity: number;
  occupied: number;
  classroomId: string | null;
}

/** Slot from GET /academics/timetables/section/:id (latest published timetable). */
export interface TimetableSlotItem {
  id: string;
  dayOfWeek: number; // 1..7 Monday..Sunday
  periodNo: number;
  startTime: string;
  endTime: string;
  subject: string;
  roomCode: string;
}

/** Classroom from GET /admin/facilities. */
export interface CampusFacilityItem {
  id: string;
  roomCode: string;
  building: string;
  roomType: string;
  capacity: number;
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

/** Published announcement from GET /communications/announcements/feed. */
export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  audienceScope: string; // Public | AllAuthenticated | Role | Grade | Section
  status: string; // Draft | PendingApproval | Scheduled | Published | Expired | Withdrawn
  publishedAt: string;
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
  totalSections: number;
  /** Week number within the current term, or null when no term is in session. */
  currentTermWeek: number | null;
  publishedNoticesCount: number;
  activeCoursesCount: number;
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
  totalSections: 0,
  currentTermWeek: null,
  publishedNoticesCount: 0,
  activeCoursesCount: 0,
}; // ZERO-MOCK: fabricated records removed
