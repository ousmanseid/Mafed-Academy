'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ActorCode } from '@mafed/shared';
import {
  LayoutDashboard,
  Shield,
  Users,
  GraduationCap,
  Wallet,
  ClipboardCheck,
  UserCheck,
  FileSearch,
  BookOpen,
  Building,
  LogOut,
  Menu,
  X,
  MessageSquare,
  UserCircle,
  ShieldCheck,
  KeyRound,
  Activity,
  ChevronRight,
  Monitor,
  HeartHandshake,
  Briefcase,
  Award,
  School,
} from 'lucide-react';
import { ConsoleHeader } from './console-header';
import { AuthenticatedUserProvider, describeUserRole } from './authenticated-user-context';
import { cachedJsonFetch } from '@/lib/client-cache';
import { performServerLogoutAndCleanup } from '@/lib/logout-cleanup';

export interface ActiveAppointmentClient {
  id: string;
  employeeId: string;
  appointmentType: string;
  departmentId?: string | null;
  departmentName?: string | null;
  gradeId?: string | null;
  gradeName?: string | null;
  sectionId?: string | null;
  startDate: string;
  endDate: string;
  status: string;
}

export interface AuthenticatedUser {
  id: string;
  username?: string;
  name: string;
  /** Given name from the verified account, when the server provides it separately. */
  firstName?: string;
  email: string;
  actorCode: ActorCode;
  roleTitle: string;
  scope: string;
  avatarInitials?: string;
  dashboardUrl?: string;
  roles?: string[];
  appointments?: ActiveAppointmentClient[];
}

export interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  allowedActors: ActorCode[];
  badge?: string;
}

export const WORKSPACE_HOME_BY_ACTOR: Record<ActorCode, { label: string; href: string; icon: React.ElementType }> = {
  [ActorCode.ACT_01]: { label: 'Super Admin Command', href: '/admin/super', icon: ShieldCheck },
  [ActorCode.ACT_02]: { label: 'Admin Operations', href: '/admin', icon: Building },
  [ActorCode.ACT_03]: { label: 'Director Executive', href: '/director', icon: Award },
  [ActorCode.ACT_04]: { label: 'Registrar Docket', href: '/registrar', icon: UserCheck },
  [ActorCode.ACT_05]: { label: 'Admissions Portal', href: '/admissions/portal', icon: ClipboardCheck },
  [ActorCode.ACT_06]: { label: 'HR Personnel', href: '/hr', icon: Briefcase },
  [ActorCode.ACT_07]: { label: 'Finance & Bursar', href: '/finance', icon: Wallet },
  [ActorCode.ACT_08]: { label: 'Teacher Classroom', href: '/teacher', icon: BookOpen },
  [ActorCode.ACT_09]: { label: 'Teacher & Dept Head', href: '/teacher', icon: Users },
  [ActorCode.ACT_10]: { label: 'Teacher & Head of Grade', href: '/teacher', icon: Shield },
  [ActorCode.ACT_11]: { label: 'Student Portal', href: '/student', icon: GraduationCap },
  [ActorCode.ACT_12]: { label: 'Parent Portal', href: '/parent', icon: HeartHandshake },
  [ActorCode.ACT_13]: { label: 'Applicant Tracker', href: '/applicant', icon: FileSearch },
  [ActorCode.ACT_14]: { label: 'IT Support Desk', href: '/it-support', icon: Monitor },
  [ActorCode.ACT_15]: { label: 'School Board', href: '/board', icon: LayoutDashboard },
  [ActorCode.ACT_16]: { label: 'Auditor & Inspector', href: '/auditor', icon: Shield },
};

export const CONSOLE_NAV_ITEMS: NavItem[] = [
  { label: 'Super Admin IAM', href: '/admin/super', icon: ShieldCheck, allowedActors: [ActorCode.ACT_01] },
  { label: 'Role Matrix & PBAC', href: '/roles', icon: KeyRound, allowedActors: [ActorCode.ACT_01] },
  { label: 'Sessions & Lockouts', href: '/sessions', icon: Activity, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_14] },
  { label: 'Immutable Audit Trail', href: '/audit', icon: FileSearch, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_16] },
  { label: 'Admin Operations', href: '/admin', icon: Building, allowedActors: [ActorCode.ACT_02] },
  { label: 'Campus Facilities', href: '/admin/facilities', icon: Building, allowedActors: [ActorCode.ACT_02, ActorCode.ACT_03] },
  { label: 'Director Executive', href: '/director', icon: Award, allowedActors: [ActorCode.ACT_03] },
  { label: 'Registrar Docket', href: '/registrar', icon: UserCheck, allowedActors: [ActorCode.ACT_04] },
  { label: 'Admissions Portal', href: '/admissions/portal', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_05] },
  { label: 'HR Personnel', href: '/hr', icon: Briefcase, allowedActors: [ActorCode.ACT_06] },
  { label: 'Recruitment Pipeline', href: '/hr/candidates', icon: Users, allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03] },
  { label: 'Leave Requests', href: '/hr/leaves', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03] },
  { label: 'Finance & Bursar', href: '/finance', icon: Wallet, allowedActors: [ActorCode.ACT_07] },
  { label: 'Teacher Classroom', href: '/teacher', icon: BookOpen, allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10] },
  { label: 'Department Head Scope', href: '/teacher/department', icon: Users, allowedActors: [ActorCode.ACT_09] },
  { label: 'Lesson Plan Reviews', href: '/teacher/department/lesson-reviews', icon: BookOpen, allowedActors: [ActorCode.ACT_09] },
  { label: 'Head of Grade Scope', href: '/teacher/grade', icon: Shield, allowedActors: [ActorCode.ACT_10] },
  { label: 'Houses & Prefects', href: '/teacher/grade/houses', icon: Users, allowedActors: [ActorCode.ACT_10] },
  { label: 'Student Portal', href: '/student', icon: GraduationCap, allowedActors: [ActorCode.ACT_11] },
  { label: 'Parent Portal', href: '/parent', icon: HeartHandshake, allowedActors: [ActorCode.ACT_12] },
  { label: 'Applicant Tracker', href: '/applicant', icon: FileSearch, allowedActors: [ActorCode.ACT_13] },
  { label: 'IT Support Desk', href: '/it-support', icon: Monitor, allowedActors: [ActorCode.ACT_14] },
  { label: 'Workstations', href: '/it-support/workstations', icon: Monitor, allowedActors: [ActorCode.ACT_14] },
  { label: 'School Board', href: '/board', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_15] },
  { label: 'Auditor & Inspector', href: '/auditor', icon: Shield, allowedActors: [ActorCode.ACT_16] },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/admin', icon: Building, allowedActors: [ActorCode.ACT_02] },
  { label: 'Academic Master Data', href: '/admin/master-data', icon: BookOpen, allowedActors: [ActorCode.ACT_02] },
  { label: 'Academic Calendar & Terms', href: '/admin/calendar', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_02] },
  { label: 'Master Timetable Matrix', href: '/admin/timetables', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_02] },
  { label: 'Campus Facilities & Labs', href: '/admin/facilities', icon: Building, allowedActors: [ActorCode.ACT_02] },
  { label: 'Section Capacity & Rosters', href: '/admin/sections', icon: Users, allowedActors: [ActorCode.ACT_02] },
  { label: 'Announcements & Notices', href: '/admin/announcements', icon: Activity, allowedActors: [ActorCode.ACT_02] },
  { label: 'Asset & Equipment Issuance', href: '/admin/assets', icon: Briefcase, allowedActors: [ActorCode.ACT_02] },
];

export const ADMISSIONS_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/admissions/portal', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_05] },
  { label: 'Campaign Operations', href: '/admissions/campaigns', icon: Activity, allowedActors: [ActorCode.ACT_05] },
  { label: 'Applicant Intake Queue', href: '/admissions/applicants', icon: Users, allowedActors: [ActorCode.ACT_05] },
  { label: 'Document Verification', href: '/admissions/documents', icon: FileSearch, allowedActors: [ActorCode.ACT_05] },
  { label: 'Entrance Examinations', href: '/admissions/examinations', icon: BookOpen, allowedActors: [ActorCode.ACT_05] },
  { label: 'Transfer Clearances', href: '/admissions/transfers', icon: ShieldCheck, allowedActors: [ActorCode.ACT_05] },
  { label: 'Decisions & Offers', href: '/admissions/decisions', icon: Award, allowedActors: [ActorCode.ACT_05] },
  { label: 'Applicant Inquiries', href: '/admissions/requests', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_05] },
];

export const BOARD_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/board', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_15] },
  { label: 'Fiduciary & Budget', href: '/board/fiduciary', icon: Wallet, allowedActors: [ActorCode.ACT_15] },
  { label: 'Academic Standards', href: '/board/academics', icon: GraduationCap, allowedActors: [ActorCode.ACT_15] },
  { label: 'Governance Resolutions', href: '/board/governance', icon: Shield, allowedActors: [ActorCode.ACT_15] },
  { label: 'Policy Ratification', href: '/board/policies', icon: BookOpen, allowedActors: [ActorCode.ACT_15] },
  { label: 'Expulsion Appeals', href: '/board/expulsions', icon: ShieldCheck, allowedActors: [ActorCode.ACT_15] },
  { label: 'Strategic Initiatives', href: '/board/strategic', icon: Award, allowedActors: [ActorCode.ACT_15] },
  { label: 'Accreditation Oversight', href: '/board/accreditation', icon: FileSearch, allowedActors: [ActorCode.ACT_15] },
];

export const DEPT_HEAD_NAV_ITEMS: NavItem[] = [
  { label: 'Department Overview', href: '/teacher/department', icon: Users, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Mark Moderation Docket', href: '/teacher/department/moderation', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Curriculum & Syllabi', href: '/teacher/department/curriculum', icon: BookOpen, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Lesson Plan Reviews', href: '/teacher/department/lesson-reviews', icon: FileSearch, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Department Faculty', href: '/teacher/department/faculty', icon: UserCheck, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Department Timetables', href: '/teacher/department/timetables', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Assessment Analytics', href: '/teacher/department/analytics', icon: Activity, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Academic Discrepancies', href: '/teacher/department/discrepancies', icon: Shield, allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
];

export const DIRECTOR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/director', icon: Award, allowedActors: [ActorCode.ACT_03] },
  { label: 'Executive Appeals', href: '/director/appeals', icon: Shield, allowedActors: [ActorCode.ACT_03] },
  { label: 'Leadership Appointments', href: '/director/appointments', icon: UserCheck, allowedActors: [ActorCode.ACT_03] },
  { label: 'Institutional Analytics', href: '/director/analytics', icon: Activity, allowedActors: [ActorCode.ACT_03] },
  { label: 'Academic & Curriculum', href: '/director/curriculum', icon: BookOpen, allowedActors: [ActorCode.ACT_03] },
  { label: 'Faculty Governance', href: '/director/faculty', icon: Users, allowedActors: [ActorCode.ACT_03] },
  { label: 'Official Circulars', href: '/director/circulars', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_03] },
  { label: 'Fee Tariff Approvals', href: '/director/fees', icon: Wallet, allowedActors: [ActorCode.ACT_03] },
  { label: 'Refund Approvals', href: '/director/refunds', icon: ShieldCheck, allowedActors: [ActorCode.ACT_03] },
  { label: 'Strategic Inquiries', href: '/director/requests', icon: FileSearch, allowedActors: [ActorCode.ACT_03] },
];

export const FINANCE_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/finance', icon: Wallet, allowedActors: [ActorCode.ACT_07] },
  { label: 'Fee Tariffs & Schedules', href: '/finance/tariffs', icon: BookOpen, allowedActors: [ActorCode.ACT_07] },
  { label: 'Student Invoices', href: '/finance/invoices', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_07] },
  { label: 'Payment Verification', href: '/finance/payments', icon: ShieldCheck, allowedActors: [ActorCode.ACT_07] },
  { label: 'Official Receipts', href: '/finance/receipts', icon: FileSearch, allowedActors: [ActorCode.ACT_07] },
  { label: 'Refunds & Adjustments', href: '/finance/refunds', icon: Activity, allowedActors: [ActorCode.ACT_07] },
  { label: 'Obligation Ledgers', href: '/finance/ledgers', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_07] },
  { label: 'Financial Reports', href: '/finance/reports', icon: Award, allowedActors: [ActorCode.ACT_07] },
];

export const GRADE_HEAD_NAV_ITEMS: NavItem[] = [
  { label: 'Grade Cohort Overview', href: '/teacher/grade', icon: Shield, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Disciplinary & Pastoral Cases', href: '/teacher/grade/cases', icon: ShieldCheck, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Cohort Academic Consensus', href: '/teacher/grade/academics', icon: GraduationCap, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Academic Probation & At-Risk', href: '/teacher/grade/probation', icon: Activity, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Cross-Section Attendance', href: '/teacher/grade/attendance', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Section Balancing Roster', href: '/teacher/grade/sections', icon: Users, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'House Points & Prefects', href: '/teacher/grade/houses', icon: Award, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Parent Conferences Docket', href: '/teacher/grade/conferences', icon: HeartHandshake, allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
];

export const HR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/hr', icon: Briefcase, allowedActors: [ActorCode.ACT_06] },
  { label: 'Employee Directory', href: '/hr/employees', icon: Users, allowedActors: [ActorCode.ACT_06] },
  { label: 'Job Vacancies', href: '/hr/vacancies', icon: Building, allowedActors: [ActorCode.ACT_06] },
  { label: 'Candidate Pipeline', href: '/hr/candidates', icon: UserCheck, allowedActors: [ActorCode.ACT_06] },
  { label: 'Employment Contracts', href: '/hr/contracts', icon: FileSearch, allowedActors: [ActorCode.ACT_06] },
  { label: 'Leave Administration', href: '/hr/leaves', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_06] },
  { label: 'Pedagogical Credentials', href: '/hr/credentials', icon: Award, allowedActors: [ActorCode.ACT_06] },
  { label: 'Director Hiring Docket', href: '/hr/hiring', icon: ShieldCheck, allowedActors: [ActorCode.ACT_06] },
];

export const IT_SUPPORT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/it-support', icon: Monitor, allowedActors: [ActorCode.ACT_14] },
  { label: 'Helpdesk Tickets', href: '/it-support/tickets', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_14] },
  { label: 'Workstations', href: '/it-support/workstations', icon: Monitor, allowedActors: [ActorCode.ACT_14] },
  { label: 'Network & Wi-Fi', href: '/it-support/network', icon: Activity, allowedActors: [ActorCode.ACT_14] },
  { label: 'Account Recovery', href: '/it-support/passwords', icon: KeyRound, allowedActors: [ActorCode.ACT_14] },
  { label: 'Hardware Inventory', href: '/it-support/hardware', icon: Building, allowedActors: [ActorCode.ACT_14] },
  { label: 'Software Licenses', href: '/it-support/software', icon: ShieldCheck, allowedActors: [ActorCode.ACT_14] },
  { label: 'System Telemetry', href: '/it-support/telemetry', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_14] },
];

export const PARENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/parent', icon: HeartHandshake, allowedActors: [ActorCode.ACT_12] },
  { label: 'My Wards & Linking', href: '/parent/children', icon: Users, allowedActors: [ActorCode.ACT_12] },
  { label: 'Ward Attendance', href: '/parent/attendance', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_12] },
  { label: 'Academic Reports', href: '/parent/results', icon: Award, allowedActors: [ActorCode.ACT_12] },
  { label: 'Tuition & Fees', href: '/parent/finance', icon: Wallet, allowedActors: [ActorCode.ACT_12] },
  { label: 'School Circulars', href: '/parent/announcements', icon: BookOpen, allowedActors: [ActorCode.ACT_12] },
  { label: 'Alerts & Messages', href: '/parent/notifications', icon: Activity, allowedActors: [ActorCode.ACT_12] },
  { label: 'Requests & Inquiries', href: '/parent/requests', icon: FileSearch, allowedActors: [ActorCode.ACT_12] },
];

export const REGISTRAR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/registrar', icon: UserCheck, allowedActors: [ActorCode.ACT_04] },
  { label: 'Student Roster', href: '/registrar/students', icon: GraduationCap, allowedActors: [ActorCode.ACT_04] },
  { label: 'Section Allocations', href: '/registrar/sections', icon: Users, allowedActors: [ActorCode.ACT_04] },
  { label: 'Transcripts & Results', href: '/registrar/transcripts', icon: Award, allowedActors: [ActorCode.ACT_04] },
  { label: 'Examinations & Final Approval', href: '/registrar/results', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_04] },
  { label: 'Digital ID Cards', href: '/registrar/id-cards', icon: ShieldCheck, allowedActors: [ActorCode.ACT_04] },
  { label: 'Guardian Links', href: '/registrar/guardians', icon: HeartHandshake, allowedActors: [ActorCode.ACT_04] },
  { label: 'Matriculation Intake', href: '/registrar/admissions', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_04] },
  { label: 'Previous Schools', href: '/registrar/schools', icon: School, allowedActors: [ActorCode.ACT_04] },
  { label: 'Academic Requests', href: '/registrar/requests', icon: FileSearch, allowedActors: [ActorCode.ACT_04] },
];

export const STUDENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/student', icon: GraduationCap, allowedActors: [ActorCode.ACT_11] },
  { label: 'Timetable', href: '/student/timetable', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_11] },
  { label: 'Attendance', href: '/student/attendance', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_11] },
  { label: 'Assignments', href: '/student/assignments', icon: BookOpen, allowedActors: [ActorCode.ACT_11] },
  { label: 'Examinations', href: '/student/examinations', icon: FileSearch, allowedActors: [ActorCode.ACT_11] },
  { label: 'Results', href: '/student/results', icon: Award, allowedActors: [ActorCode.ACT_11] },
  { label: 'Fees & Payments', href: '/student/finance', icon: Wallet, allowedActors: [ActorCode.ACT_11] },
  { label: 'Announcements', href: '/student/announcements', icon: Activity, allowedActors: [ActorCode.ACT_11] },
  { label: 'Notifications', href: '/student/notifications', icon: ShieldCheck, allowedActors: [ActorCode.ACT_11] },
  { label: 'Requests & Complaints', href: '/student/requests', icon: Shield, allowedActors: [ActorCode.ACT_11] },
];

export const SUPER_ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/admin/super', icon: ShieldCheck, allowedActors: [ActorCode.ACT_01] },
  { label: 'Audit Trail & Forensic Logs', href: '/admin/super/audit', icon: FileSearch, allowedActors: [ActorCode.ACT_01] },
  { label: 'RBAC Roles & Permissions', href: '/admin/super/roles', icon: KeyRound, allowedActors: [ActorCode.ACT_01] },
  { label: 'Security & Cryptographic Keys', href: '/admin/super/security', icon: Shield, allowedActors: [ActorCode.ACT_01] },
  { label: 'Database Backups & Disaster', href: '/admin/super/backups', icon: Building, allowedActors: [ActorCode.ACT_01] },
  { label: 'Infrastructure Telemetry', href: '/admin/super/telemetry', icon: Activity, allowedActors: [ActorCode.ACT_01] },
  { label: 'Lockouts & Session Controls', href: '/admin/super/sessions', icon: Monitor, allowedActors: [ActorCode.ACT_01] },
  { label: 'API Integrations & Webhooks', href: '/admin/super/integrations', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_01] },
];

export const TEACHER_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/teacher', icon: BookOpen, allowedActors: [ActorCode.ACT_08] },
  { label: 'Teaching Timetable', href: '/teacher/timetable', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_08] },
  { label: 'Period Attendance', href: '/teacher/attendance', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_08] },
  { label: 'Classroom Gradebook', href: '/teacher/gradebook', icon: Award, allowedActors: [ActorCode.ACT_08] },
  { label: 'Assignments & Tasks', href: '/teacher/assignments', icon: FileSearch, allowedActors: [ActorCode.ACT_08] },
  { label: 'Submissions Grading', href: '/teacher/submissions', icon: ShieldCheck, allowedActors: [ActorCode.ACT_08] },
  { label: 'Lesson Plans & Syllabus', href: '/teacher/lessons', icon: BookOpen, allowedActors: [ActorCode.ACT_08] },
  { label: 'Student Pastoral Notes', href: '/teacher/students', icon: Users, allowedActors: [ActorCode.ACT_08] },
];

export const AUDITOR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/auditor', icon: Shield, allowedActors: [ActorCode.ACT_16] },
  { label: 'Immutable Audit Trail', href: '/audit', icon: FileSearch, allowedActors: [ActorCode.ACT_16] },
];

export const APPLICANT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/applicant', icon: FileSearch, allowedActors: [ActorCode.ACT_13] },
];

const DEDICATED_NAV_BY_ACTOR: Partial<Record<ActorCode, NavItem[]>> = {
  [ActorCode.ACT_01]: SUPER_ADMIN_NAV_ITEMS,
  [ActorCode.ACT_02]: ADMIN_NAV_ITEMS,
  [ActorCode.ACT_03]: DIRECTOR_NAV_ITEMS,
  [ActorCode.ACT_04]: REGISTRAR_NAV_ITEMS,
  [ActorCode.ACT_05]: ADMISSIONS_NAV_ITEMS,
  [ActorCode.ACT_06]: HR_NAV_ITEMS,
  [ActorCode.ACT_07]: FINANCE_NAV_ITEMS,
  [ActorCode.ACT_08]: TEACHER_NAV_ITEMS,
  [ActorCode.ACT_09]: TEACHER_NAV_ITEMS,
  [ActorCode.ACT_10]: TEACHER_NAV_ITEMS,
  [ActorCode.ACT_11]: STUDENT_NAV_ITEMS,
  [ActorCode.ACT_12]: PARENT_NAV_ITEMS,
  [ActorCode.ACT_13]: APPLICANT_NAV_ITEMS,
  [ActorCode.ACT_14]: IT_SUPPORT_NAV_ITEMS,
  [ActorCode.ACT_15]: BOARD_NAV_ITEMS,
  [ActorCode.ACT_16]: AUDITOR_NAV_ITEMS,
};

export interface KelemeNavEntry {
  /** Existing actor-scoped Keleme chat route (real backend-backed chat page). */
  href: string;
  /** What Keleme helps this actor with, shown under the Keleme name. */
  focus: string;
}

/**
 * Keleme AI assistant entry per actor. Only actors that already had a Keleme chat page get one;
 * Department Heads and Heads of Grade use the Teacher portal chat.
 */
export const KELEME_NAV_BY_ACTOR: Partial<Record<ActorCode, KelemeNavEntry>> = {
  [ActorCode.ACT_01]: { href: '/admin/super/keleme', focus: 'Security copilot' },
  [ActorCode.ACT_02]: { href: '/admin/keleme', focus: 'Operations copilot' },
  [ActorCode.ACT_03]: { href: '/director/keleme', focus: 'Strategy advisor' },
  [ActorCode.ACT_04]: { href: '/registrar/keleme', focus: 'Regulations advisor' },
  [ActorCode.ACT_05]: { href: '/admissions/keleme', focus: 'Intake advisor' },
  [ActorCode.ACT_06]: { href: '/hr/keleme', focus: 'HR advisor' },
  [ActorCode.ACT_07]: { href: '/finance/keleme', focus: 'Finance advisor' },
  [ActorCode.ACT_08]: { href: '/teacher/keleme', focus: 'Lesson planner' },
  [ActorCode.ACT_09]: { href: '/teacher/keleme', focus: 'Lesson planner' },
  [ActorCode.ACT_10]: { href: '/teacher/keleme', focus: 'Lesson planner' },
  [ActorCode.ACT_11]: { href: '/student/keleme', focus: 'Study help' },
  [ActorCode.ACT_12]: { href: '/parent/keleme', focus: 'Family help' },
  [ActorCode.ACT_14]: { href: '/it-support/keleme', focus: 'Tech copilot' },
  [ActorCode.ACT_15]: { href: '/board/keleme', focus: 'Board copilot' },
};

/** Single account entry shared by every actor: the unified profile page (info, settings, password, security, notifications). */
export const PROFILE_NAV_ITEM = { label: 'Profile', href: '/profile' } as const;

const OVERVIEW_ROOTS = new Set(['/admin', '/admin/super', '/teacher', '/teacher/department', '/teacher/grade']);

export function AuthenticatedLayout({
  user,
  children,
}: {
  user: AuthenticatedUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    cachedJsonFetch<{ unreadCount?: number; notifications?: any[] }>('/api/v1/notifications', {
      ttlMs: 30_000,
    })
      .then(({ ok, data }) => {
        if (!active || !ok || !data) return;
        if (typeof data.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        } else if (Array.isArray(data.notifications)) {
          setUnreadCount(data.notifications.filter((n: any) => !n.readAt).length);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isAppointmentCurrentlyActive = (apt: NonNullable<AuthenticatedUser['appointments']>[number]) => {
    if (apt.status !== 'Active') return false;
    const now = Date.now();
    if (apt.startDate) {
      const startMs = Date.parse(apt.startDate);
      if (!Number.isNaN(startMs) && startMs > now) return false;
    }
    if (apt.endDate) {
      const normalizedEnd = /^\d{4}-\d{2}-\d{2}$/.test(apt.endDate)
        ? `${apt.endDate}T23:59:59.999Z`
        : apt.endDate;
      const endMs = Date.parse(normalizedEnd);
      if (!Number.isNaN(endMs) && endMs < now) return false;
    }
    return true;
  };

  const effectiveActors = useMemo(() => {
    const isTeacherPortalUser =
      user.actorCode === ActorCode.ACT_08 ||
      user.actorCode === ActorCode.ACT_09 ||
      user.actorCode === ActorCode.ACT_10;

    const actors = new Set<ActorCode>([user.actorCode]);
    for (const r of user.roles ?? []) {
      if (isTeacherPortalUser && (r === ActorCode.ACT_09 || r === ActorCode.ACT_10)) {
        continue;
      }
      actors.add(r as ActorCode);
    }

    if (isTeacherPortalUser) {
      actors.delete(ActorCode.ACT_09);
      actors.delete(ActorCode.ACT_10);
    }
    for (const apt of user.appointments ?? []) {
      if (isAppointmentCurrentlyActive(apt)) {
        if (apt.appointmentType === 'DepartmentHead') actors.add(ActorCode.ACT_09);
        if (apt.appointmentType === 'HeadOfGrade') actors.add(ActorCode.ACT_10);
      }
    }
    return actors;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.actorCode, user.roles, user.appointments]);

  const allowedNavItems = useMemo(() => {
    if (
      user.actorCode === ActorCode.ACT_08 ||
      user.actorCode === ActorCode.ACT_09 ||
      user.actorCode === ActorCode.ACT_10
    ) {
      const items = [...TEACHER_NAV_ITEMS];
      if (effectiveActors.has(ActorCode.ACT_09)) {
        items.push(...DEPT_HEAD_NAV_ITEMS);
      }
      if (effectiveActors.has(ActorCode.ACT_10)) {
        items.push(...GRADE_HEAD_NAV_ITEMS);
      }
      return items;
    }

    return (
      DEDICATED_NAV_BY_ACTOR[user.actorCode] ||
      CONSOLE_NAV_ITEMS.filter((item) => item.allowedActors.includes(user.actorCode))
    );
  }, [user.actorCode, effectiveActors]);

  const kelemeEntry = KELEME_NAV_BY_ACTOR[user.actorCode];
  const kelemeActive = Boolean(kelemeEntry && (pathname === kelemeEntry.href || pathname.startsWith(`${kelemeEntry.href}/`)));
  const profileActive = pathname === PROFILE_NAV_ITEM.href || pathname.startsWith(`${PROFILE_NAV_ITEM.href}/`);
  const roleLabel = describeUserRole(user);
  const primaryHome = WORKSPACE_HOME_BY_ACTOR[user.actorCode];

  const handleLogout = async () => {
    await performServerLogoutAndCleanup();
    router.replace('/login');
  };

  const navItemClass = (isActive: boolean) =>
    `ui-nav-item flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
      isActive
        ? 'bg-white text-stitch-primary shadow-sm border-l-4 border-stitch-crimson'
        : 'text-slate-200 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <AuthenticatedUserProvider user={user}>
    <div className="min-h-screen bg-stitch-bg flex text-slate-900 font-sans">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-68 bg-stitch-primary text-white flex flex-col transition-transform duration-200 ease-out border-r border-stitch-primary-800 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/15 bg-[#07102E] shrink-0">
          <Link href={primaryHome?.href || '/profile'} className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-white border border-white/25 p-0.5 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src="/images/mafed-crest.png"
                alt="MAFED Crest"
                className="w-7 h-8 object-contain"
              />
            </div>
            <div>
              <span className="font-heading font-bold text-sm tracking-tight text-white block leading-none">
                MAFED ACADEMY
              </span>
              <span className="text-[10px] text-stitch-gold-300 font-mono tracking-wider">
                SMIS Enterprise
              </span>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-200 hover:bg-white/10"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div>
            <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-300/75 block mb-2">
              {roleLabel ? `${roleLabel} Workspace` : 'Workspace'}
            </span>
            <nav className="space-y-1" aria-label="Workspace navigation">
              {allowedNavItems.map((item) => {
                const isActive =
                  pathname === item.href || (!OVERVIEW_ROOTS.has(item.href) && pathname.startsWith(`${item.href}/`));
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    aria-current={isActive ? 'page' : undefined}
                    className={navItemClass(isActive)}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-stitch-crimson' : 'text-stitch-gold-300'}`} />
                      <span className="truncate">{item.label}</span>
                    </div>
                    {item.badge && !isActive && (
                      <span className="ml-2 shrink-0 text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-stitch-crimson/60 text-white border border-white/15">
                        {item.badge}
                      </span>
                    )}
                    {isActive && <ChevronRight className="w-3.5 h-3.5 text-stitch-primary" />}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div>
            <span className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-300/75 block mb-2">
              Account
            </span>
            <nav className="space-y-1" aria-label="Account navigation">
              <Link
                href={PROFILE_NAV_ITEM.href}
                onClick={() => setSidebarOpen(false)}
                aria-current={profileActive ? 'page' : undefined}
                className={navItemClass(profileActive)}
              >
                <div className="flex items-center gap-2.5 truncate">
                  <UserCircle className={`w-4 h-4 shrink-0 ${profileActive ? 'text-stitch-crimson' : 'text-stitch-gold-300'}`} />
                  <span className="truncate">{PROFILE_NAV_ITEM.label}</span>
                </div>
                {profileActive && <ChevronRight className="w-3.5 h-3.5 text-stitch-primary" />}
              </Link>
            </nav>
          </div>
        </div>

        {kelemeEntry && (
          <div className="px-3 pb-3 shrink-0">
            <Link
              href={kelemeEntry.href}
              onClick={() => setSidebarOpen(false)}
              aria-current={kelemeActive ? 'page' : undefined}
              aria-label={`Keleme AI Assistant: ${kelemeEntry.focus}`}
              data-testid="keleme-nav-entry"
              className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 transition-colors ${
                kelemeActive
                  ? 'bg-[#540518] border-[#DFB478] shadow-lg'
                  : 'bg-[#0B1843] border-[#DFB478]/70 hover:bg-[#540518] hover:border-[#DFB478]'
              }`}
            >
              <span className="relative w-9 h-9 rounded-full bg-[#0B1843] border-2 border-[#DFB478] flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4 text-[#DFB478] transition-transform duration-300 group-hover:scale-110" />
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-[#540518] border-2 border-[#DFB478] rounded-full" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-bold text-white leading-tight">Keleme AI Assistant</span>
                <span className="block text-[10px] text-[#DFB478] truncate">{kelemeEntry.focus}</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#DFB478] shrink-0" />
            </Link>
          </div>
        )}

        <div className="p-4 border-t border-white/15 bg-[#07102E] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-stitch-crimson border border-stitch-gold-300/50 flex items-center justify-center font-bold text-xs text-white">
              {user.avatarInitials || user.name.substring(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-white truncate">{user.name}</div>
              <div className="text-[11px] text-slate-300 truncate">{roleLabel}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="ui-cta flex items-center gap-1 px-2 py-1 rounded-md border border-transparent text-red-300 hover:text-white hover:bg-red-500/25 hover:border-red-300/40 active:bg-red-500/35 text-[11px] font-semibold cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="ui-bold-stable" data-label="Log Out">Log Out</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center lg:hidden bg-white border-b border-stitch-border px-4 h-14 justify-between sticky top-0 z-30">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg border border-slate-200 text-slate-700"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-heading font-bold text-sm text-stitch-primary">MAFED SMIS</span>
          <span className="text-xs font-semibold bg-slate-100 px-2 py-0.5 rounded truncate max-w-[45%]">{roleLabel}</span>
        </div>

        <ConsoleHeader user={user} unreadNotificationsCount={unreadCount} onLogout={handleLogout} />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
    </AuthenticatedUserProvider>
  );
}
