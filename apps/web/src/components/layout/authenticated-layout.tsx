'use client';

import { useDialogKeys } from '@/lib/use-dialog-keys';
import { PhoneTables } from './phone-tables';
import { PhoneTabBar, phoneTabs } from './phone-tab-bar';
import React, { startTransition, useMemo, useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/link';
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
  X,
  MessageSquare,
  UserCircle,
  ShieldCheck,
  KeyRound,
  Activity,
  Monitor,
  HeartHandshake,
  Briefcase,
  Award,
  School,
  Bell,
  CalendarDays,
  CalendarClock,
  Receipt,
  FileText,
  CreditCard,
  ChartColumn,
  Megaphone,
  Database,
  Wifi,
  Laptop,
  HardDrive,
  Package,
  Landmark,
  Scale,
  Target,
  BadgeCheck,
  IdCard,
  Inbox,
  NotebookPen,
  ClipboardList,
  ListChecks,
  Gavel,
  Plug,
  Lock,
  History,
  Layers,
  Building2,
  Coins,
  RotateCcw,
  BookMarked,
  Trophy,
  TriangleAlert,
  MessagesSquare,
  ShieldAlert,
  Gauge,
  ArrowUpRight,
  UserPlus,
  FileCheck,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Languages,
} from 'lucide-react';
import { useT } from '@/lib/i18n';
import { AcademicBackground } from './academic-background';
import { ConsoleHeader } from './console-header';
import { AuthenticatedUserProvider, describeUserRole } from './authenticated-user-context';
import { performServerLogoutAndCleanup } from '@/lib/logout-cleanup';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { prefetchSection } from '@/lib/shared-role-store';
import { NOTIFICATIONS_CHANGED_EVENT } from '@/lib/notification-badge';
import { KelemeLauncher } from '../keleme/keleme-launcher';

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
  /** Students only: Graduated, Transferred_Out and Withdrawn open the former student portal. */
  studentStatus?: string;
}

export interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  allowedActors: ActorCode[];
  badge?: string;
  /** Sidebar group heading this item is listed under. */
  section?: string;
}

export const WORKSPACE_HOME_BY_ACTOR: Record<ActorCode, { label: string; href: string; icon: React.ElementType }> = {
  [ActorCode.ACT_01]: { label: 'Super Admin', href: '/admin/super', icon: ShieldCheck },
  [ActorCode.ACT_02]: { label: 'Administration', href: '/admin', icon: Building },
  [ActorCode.ACT_03]: { label: 'Director', href: '/director', icon: Award },
  [ActorCode.ACT_04]: { label: 'Registrar', href: '/registrar', icon: UserCheck },
  [ActorCode.ACT_05]: { label: 'Admissions', href: '/admissions/portal', icon: ClipboardCheck },
  [ActorCode.ACT_06]: { label: 'Human Resources', href: '/hr', icon: Briefcase },
  [ActorCode.ACT_07]: { label: 'Finance', href: '/finance', icon: Wallet },
  [ActorCode.ACT_08]: { label: 'Teacher', href: '/teacher', icon: BookOpen },
  [ActorCode.ACT_09]: { label: 'Teacher and Department Head', href: '/teacher', icon: Users },
  [ActorCode.ACT_10]: { label: 'Teacher and Head of Grade', href: '/teacher', icon: Shield },
  [ActorCode.ACT_11]: { label: 'Student Portal', href: '/student', icon: GraduationCap },
  [ActorCode.ACT_12]: { label: 'Parent Portal', href: '/parent', icon: HeartHandshake },
  [ActorCode.ACT_13]: { label: 'My Application', href: '/applicant', icon: FileSearch },
  [ActorCode.ACT_14]: { label: 'IT Support', href: '/it-support', icon: Monitor },
  [ActorCode.ACT_15]: { label: 'School Board', href: '/board', icon: LayoutDashboard },
};

export const CONSOLE_NAV_ITEMS: NavItem[] = [
  { label: 'User Accounts', href: '/admin/super', icon: ShieldCheck, allowedActors: [ActorCode.ACT_01] },
  { label: 'Roles & Permissions', href: '/roles', icon: KeyRound, allowedActors: [ActorCode.ACT_01] },
  { label: 'Sign-ins and Locked Accounts', href: '/sessions', icon: Activity, allowedActors: [ActorCode.ACT_01] },
  { label: 'Audit Trail', href: '/audit', icon: FileSearch, allowedActors: [ActorCode.ACT_01] },
  { label: 'Administration', href: '/admin', icon: Building, allowedActors: [ActorCode.ACT_02] },
  { label: 'Campus Facilities', href: '/admin/facilities', icon: Building, allowedActors: [ActorCode.ACT_02, ActorCode.ACT_03] },
  { label: 'Director', href: '/director', icon: Award, allowedActors: [ActorCode.ACT_03] },
  { label: 'Registrar', href: '/registrar', icon: UserCheck, allowedActors: [ActorCode.ACT_04] },
  { label: 'Admissions', href: '/admissions/portal', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_05] },
  { label: 'Human Resources', href: '/hr', icon: Briefcase, allowedActors: [ActorCode.ACT_06] },
  { label: 'Candidates', href: '/hr/candidates', icon: Users, allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03] },
  { label: 'Leave Requests', href: '/hr/leaves', icon: ClipboardCheck, allowedActors: [ActorCode.ACT_06, ActorCode.ACT_03] },
  { label: 'Finance', href: '/finance', icon: Wallet, allowedActors: [ActorCode.ACT_07] },
  { label: 'Teacher', href: '/teacher', icon: BookOpen, allowedActors: [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10] },
  { label: 'Department', href: '/teacher/department', icon: Users, allowedActors: [ActorCode.ACT_09] },
  { label: 'Lesson Plan Reviews', href: '/teacher/department/lesson-reviews', icon: BookOpen, allowedActors: [ActorCode.ACT_09] },
  { label: 'Grade', href: '/teacher/grade', icon: Shield, allowedActors: [ActorCode.ACT_10] },
  { label: 'Houses & Prefects', href: '/teacher/grade/houses', icon: Users, allowedActors: [ActorCode.ACT_10] },
  { label: 'Student Portal', href: '/student', icon: GraduationCap, allowedActors: [ActorCode.ACT_11] },
  { label: 'Parent Portal', href: '/parent', icon: HeartHandshake, allowedActors: [ActorCode.ACT_12] },
  { label: 'My Application', href: '/applicant', icon: FileSearch, allowedActors: [ActorCode.ACT_13] },
  { label: 'IT Support', href: '/it-support', icon: Monitor, allowedActors: [ActorCode.ACT_14] },
  { label: 'Workstations', href: '/it-support/workstations', icon: Monitor, allowedActors: [ActorCode.ACT_14] },
  { label: 'School Board', href: '/board', icon: LayoutDashboard, allowedActors: [ActorCode.ACT_15] },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/admin', icon: Building, section: 'Overview', allowedActors: [ActorCode.ACT_02] },
  { label: 'Courses', href: '/admin/master-data', icon: Layers, section: 'Academic Setup', allowedActors: [ActorCode.ACT_02] },
  { label: 'Academic Calendar', href: '/admin/calendar', icon: CalendarDays, section: 'Academic Setup', allowedActors: [ActorCode.ACT_02] },
  { label: 'Timetables', href: '/admin/timetables', icon: CalendarClock, section: 'Academic Setup', allowedActors: [ActorCode.ACT_02] },
  { label: 'Rooms and Facilities', href: '/admin/facilities', icon: Building2, section: 'Campus & Rosters', allowedActors: [ActorCode.ACT_02] },
  { label: 'Sections', href: '/admin/sections', icon: Users, section: 'Campus & Rosters', allowedActors: [ActorCode.ACT_02] },
  { label: 'Announcements', href: '/admin/announcements', icon: Megaphone, section: 'Communication & Assets', allowedActors: [ActorCode.ACT_02] },
  { label: 'Equipment', href: '/admin/assets', icon: Package, section: 'Communication & Assets', allowedActors: [ActorCode.ACT_02] },
  // The Super Admin console, without account creation (Admins manage existing accounts only).
  { label: 'User Accounts', href: '/admin/super', icon: ShieldCheck, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
  { label: 'Activity History', href: '/admin/super/audit', icon: History, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
  { label: 'Sign-ins and Locked Accounts', href: '/admin/super/sessions', icon: Monitor, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
  { label: 'Roles and Permissions', href: '/admin/super/roles', icon: KeyRound, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
  { label: 'System Health', href: '/admin/super/telemetry', icon: Gauge, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
  { label: 'Connected Services', href: '/admin/super/integrations', icon: Plug, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
  { label: 'Email', href: '/admin/super/emails', icon: Megaphone, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
  { label: 'Translations', href: '/admin/super/translations', icon: Languages, section: 'System Administration', allowedActors: [ActorCode.ACT_02] },
];

export const ADMISSIONS_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/admissions/portal', icon: ClipboardCheck, section: 'Overview', allowedActors: [ActorCode.ACT_05] },
  { label: 'Admission Campaigns', href: '/admissions/campaigns', icon: Megaphone, section: 'Intake', allowedActors: [ActorCode.ACT_05] },
  { label: 'Applications', href: '/admissions/applicants', icon: Inbox, section: 'Intake', allowedActors: [ActorCode.ACT_05] },
  { label: 'Documents', href: '/admissions/documents', icon: FileCheck, section: 'Intake', allowedActors: [ActorCode.ACT_05] },
  { label: 'Transfers', href: '/admissions/transfers', icon: ArrowUpRight, section: 'Intake', allowedActors: [ActorCode.ACT_05] },
  { label: 'Decisions', href: '/admissions/decisions', icon: BadgeCheck, section: 'Decisions & Follow-up', allowedActors: [ActorCode.ACT_05] },
  { label: 'Applicant Inquiries', href: '/admissions/requests', icon: MessagesSquare, section: 'Decisions & Follow-up', allowedActors: [ActorCode.ACT_05] },
];

export const BOARD_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/board', icon: LayoutDashboard, section: 'Overview', allowedActors: [ActorCode.ACT_15] },
  { label: 'Fee Collection', href: '/board/fiduciary', icon: Landmark, section: 'Oversight', allowedActors: [ActorCode.ACT_15] },
  { label: 'Academic Standards', href: '/board/academics', icon: GraduationCap, section: 'Oversight', allowedActors: [ActorCode.ACT_15] },
  { label: 'Resolutions', href: '/board/governance', icon: Gavel, section: 'Governance', allowedActors: [ActorCode.ACT_15] },
  { label: 'Policies', href: '/board/policies', icon: Scale, section: 'Governance', allowedActors: [ActorCode.ACT_15] },
  { label: 'Expulsion Appeals', href: '/board/expulsions', icon: ShieldAlert, section: 'Governance', allowedActors: [ActorCode.ACT_15] },
  { label: 'Capital Projects', href: '/board/strategic', icon: Target, section: 'Governance', allowedActors: [ActorCode.ACT_15] },
  { label: 'Accreditation', href: '/board/accreditation', icon: BadgeCheck, section: 'Governance', allowedActors: [ActorCode.ACT_15] },
];

export const DEPT_HEAD_NAV_ITEMS: NavItem[] = [
  { label: 'Department Overview', href: '/teacher/department', icon: Users, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Mark Approval', href: '/teacher/department/moderation', icon: ListChecks, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Curriculum', href: '/teacher/department/curriculum', icon: BookMarked, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Lesson Plan Reviews', href: '/teacher/department/lesson-reviews', icon: FileSearch, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Teachers', href: '/teacher/department/faculty', icon: UserCheck, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Department Timetables', href: '/teacher/department/timetables', icon: CalendarClock, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Results Analysis', href: '/teacher/department/analytics', icon: ChartColumn, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
  { label: 'Mark Corrections', href: '/teacher/department/discrepancies', icon: TriangleAlert, section: 'Department Head', allowedActors: [ActorCode.ACT_09], badge: 'Dept Head' },
];

export const DIRECTOR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/director', icon: Award, section: 'Overview', allowedActors: [ActorCode.ACT_03] },
  { label: 'Appeals', href: '/director/appeals', icon: Gavel, section: 'Leadership', allowedActors: [ActorCode.ACT_03] },
  { label: 'Marks to Approve', href: '/director/marks', icon: ClipboardCheck, section: 'Leadership', allowedActors: [ActorCode.ACT_03] },
  { label: 'Student Approvals', href: '/director/approvals', icon: GraduationCap, section: 'Leadership', allowedActors: [ActorCode.ACT_03] },
  { label: 'Signatures', href: '/director/signatures', icon: PenLine, section: 'Leadership', allowedActors: [ActorCode.ACT_03] },
  { label: 'Graduation & Transfers', href: '/director/student-exit', icon: ArrowUpRight, section: 'Leadership', allowedActors: [ActorCode.ACT_03] },
  { label: 'Leadership Appointments', href: '/director/appointments', icon: UserCheck, section: 'Leadership', allowedActors: [ActorCode.ACT_03] },
  { label: 'School Statistics', href: '/director/analytics', icon: ChartColumn, section: 'Academic & Staff Oversight', allowedActors: [ActorCode.ACT_03] },
  { label: 'Curriculum', href: '/director/curriculum', icon: BookMarked, section: 'Academic & Staff Oversight', allowedActors: [ActorCode.ACT_03] },
  { label: 'Staff and Payroll', href: '/director/faculty', icon: Users, section: 'Academic & Staff Oversight', allowedActors: [ActorCode.ACT_03] },
  { label: 'Announcements', href: '/director/circulars', icon: Megaphone, section: 'Academic & Staff Oversight', allowedActors: [ActorCode.ACT_03] },
  { label: 'Fee Approvals', href: '/director/fees', icon: Coins, section: 'Financial Approvals', allowedActors: [ActorCode.ACT_03] },
  { label: 'Refund Approvals', href: '/director/refunds', icon: RotateCcw, section: 'Financial Approvals', allowedActors: [ActorCode.ACT_03] },
  { label: 'Requests', href: '/director/requests', icon: MessagesSquare, section: 'Inquiries', allowedActors: [ActorCode.ACT_03] },
];

export const FINANCE_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/finance', icon: Wallet, section: 'Overview', allowedActors: [ActorCode.ACT_07] },
  { label: 'Fee Tariffs', href: '/finance/tariffs', icon: Coins, section: 'Billing', allowedActors: [ActorCode.ACT_07] },
  { label: 'Student Invoices', href: '/finance/invoices', icon: FileText, section: 'Billing', allowedActors: [ActorCode.ACT_07] },
  { label: 'Document Fees', href: '/finance/document-fees', icon: Receipt, section: 'Billing', allowedActors: [ActorCode.ACT_07] },
  { label: 'Payments', href: '/finance/payments', icon: CreditCard, section: 'Payments', allowedActors: [ActorCode.ACT_07] },
  { label: 'Official Receipts', href: '/finance/receipts', icon: Receipt, section: 'Payments', allowedActors: [ActorCode.ACT_07] },
  { label: 'Refunds & Adjustments', href: '/finance/refunds', icon: RotateCcw, section: 'Payments', allowedActors: [ActorCode.ACT_07] },
  { label: 'Student Balances', href: '/finance/ledgers', icon: BookOpen, section: 'Reporting', allowedActors: [ActorCode.ACT_07] },
  { label: 'Financial Reports', href: '/finance/reports', icon: ChartColumn, section: 'Reporting', allowedActors: [ActorCode.ACT_07] },
];

export const GRADE_HEAD_NAV_ITEMS: NavItem[] = [
  { label: 'Grade Overview', href: '/teacher/grade', icon: Shield, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Student Cases', href: '/teacher/grade/cases', icon: ShieldAlert, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Grade Results', href: '/teacher/grade/academics', icon: GraduationCap, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Grade Timetable', href: '/teacher/grade/timetable', icon: CalendarClock, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Students Needing Support', href: '/teacher/grade/probation', icon: TriangleAlert, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Attendance', href: '/teacher/grade/attendance', icon: ClipboardList, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Sections', href: '/teacher/grade/sections', icon: Users, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'House Points & Prefects', href: '/teacher/grade/houses', icon: Trophy, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
  { label: 'Parent Meetings', href: '/teacher/grade/conferences', icon: HeartHandshake, section: 'Head of Grade', allowedActors: [ActorCode.ACT_10], badge: 'Grade Head' },
];

export const HR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/hr', icon: Briefcase, section: 'Overview', allowedActors: [ActorCode.ACT_06] },
  { label: 'Employee Directory', href: '/hr/employees', icon: Users, section: 'Workforce', allowedActors: [ActorCode.ACT_06] },
  { label: 'Job Vacancies', href: '/hr/vacancies', icon: Building2, section: 'Recruitment', allowedActors: [ActorCode.ACT_06] },
  { label: 'Candidates', href: '/hr/candidates', icon: UserPlus, section: 'Recruitment', allowedActors: [ActorCode.ACT_06] },
  { label: 'Employment Contracts', href: '/hr/contracts', icon: FileText, section: 'Recruitment', allowedActors: [ActorCode.ACT_06] },
  { label: 'Leave Administration', href: '/hr/leaves', icon: CalendarDays, section: 'Staff Administration', allowedActors: [ActorCode.ACT_06] },
  { label: 'Teaching Credentials', href: '/hr/credentials', icon: Award, section: 'Staff Administration', allowedActors: [ActorCode.ACT_06] },
  { label: 'Hiring Approvals', href: '/hr/hiring', icon: ShieldCheck, section: 'Staff Administration', allowedActors: [ActorCode.ACT_06] },
];

export const IT_SUPPORT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/it-support', icon: Monitor, section: 'Overview', allowedActors: [ActorCode.ACT_14] },
  { label: 'Helpdesk Tickets', href: '/it-support/tickets', icon: ClipboardList, section: 'Support', allowedActors: [ActorCode.ACT_14] },
  { label: 'Workstations', href: '/it-support/workstations', icon: Laptop, section: 'Support', allowedActors: [ActorCode.ACT_14] },
  { label: 'Network & Wi-Fi', href: '/it-support/network', icon: Wifi, section: 'Support', allowedActors: [ActorCode.ACT_14] },
  { label: 'Account Recovery', href: '/it-support/passwords', icon: KeyRound, section: 'Support', allowedActors: [ActorCode.ACT_14] },
  { label: 'Hardware Inventory', href: '/it-support/hardware', icon: HardDrive, section: 'Assets & Health', allowedActors: [ActorCode.ACT_14] },
  { label: 'Software Licenses', href: '/it-support/software', icon: ShieldCheck, section: 'Assets & Health', allowedActors: [ActorCode.ACT_14] },
  { label: 'System Health', href: '/it-support/telemetry', icon: Gauge, section: 'Assets & Health', allowedActors: [ActorCode.ACT_14] },
];

export const PARENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/parent', icon: HeartHandshake, section: 'Overview', allowedActors: [ActorCode.ACT_12] },
  { label: 'My Children', href: '/parent/children', icon: Users, section: 'My Children', allowedActors: [ActorCode.ACT_12] },
  { label: 'Attendance', href: '/parent/attendance', icon: ClipboardList, section: 'My Children', allowedActors: [ActorCode.ACT_12] },
  { label: 'Class Timetable', href: '/parent/timetable', icon: CalendarClock, section: 'My Children', allowedActors: [ActorCode.ACT_12] },
  { label: 'Results', href: '/parent/results', icon: Award, section: 'My Children', allowedActors: [ActorCode.ACT_12] },
  { label: 'Documents & Transfer', href: '/parent/documents', icon: FileText, section: 'My Children', allowedActors: [ActorCode.ACT_12] },
  { label: 'Fees', href: '/parent/finance', icon: Wallet, section: 'Fees & Payments', allowedActors: [ActorCode.ACT_12] },
  { label: 'Announcements', href: '/parent/announcements', icon: Megaphone, section: 'Communication', allowedActors: [ActorCode.ACT_12] },
  { label: 'Notifications', href: '/parent/notifications', icon: Bell, section: 'Communication', allowedActors: [ActorCode.ACT_12] },
  { label: 'Requests & Inquiries', href: '/parent/requests', icon: MessagesSquare, section: 'Communication', allowedActors: [ActorCode.ACT_12] },
];

export const REGISTRAR_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/registrar', icon: UserCheck, section: 'Overview', allowedActors: [ActorCode.ACT_04] },
  { label: 'Student Roster', href: '/registrar/students', icon: GraduationCap, section: 'Students', allowedActors: [ActorCode.ACT_04] },
  { label: 'Section Placement', href: '/registrar/sections', icon: Users, section: 'Students', allowedActors: [ActorCode.ACT_04] },
  { label: 'Promotion and Re-registration', href: '/registrar/progression', icon: ArrowUpRight, section: 'Students', allowedActors: [ActorCode.ACT_04] },
  { label: 'Graduation', href: '/registrar/graduation', icon: GraduationCap, section: 'Student Exit & Graduation', allowedActors: [ActorCode.ACT_04] },
  { label: 'Transfers', href: '/registrar/transfers', icon: ArrowUpRight, section: 'Student Exit & Graduation', allowedActors: [ActorCode.ACT_04] },
  { label: 'Former Students', href: '/registrar/former-students', icon: History, section: 'Student Exit & Graduation', allowedActors: [ActorCode.ACT_04] },
  { label: 'Withdrawals & Approvals', href: '/registrar/leavers', icon: ListChecks, section: 'Student Exit & Graduation', allowedActors: [ActorCode.ACT_04] },
  { label: 'Transcripts & Results', href: '/registrar/transcripts', icon: Award, section: 'Academic Records', allowedActors: [ActorCode.ACT_04] },
  { label: 'Mark Submission', href: '/registrar/results', icon: ListChecks, section: 'Academic Records', allowedActors: [ActorCode.ACT_04] },
  { label: 'Digital ID Cards', href: '/registrar/id-cards', icon: IdCard, section: 'Academic Records', allowedActors: [ActorCode.ACT_04] },
  { label: 'Guardian Links', href: '/registrar/guardians', icon: HeartHandshake, section: 'Enrollment', allowedActors: [ActorCode.ACT_04] },
  { label: 'New Student Registration', href: '/registrar/admissions', icon: UserPlus, section: 'Enrollment', allowedActors: [ActorCode.ACT_04] },
  { label: 'Previous Schools', href: '/registrar/schools', icon: School, section: 'Enrollment', allowedActors: [ActorCode.ACT_04] },
  { label: 'Academic Requests', href: '/registrar/requests', icon: MessagesSquare, section: 'Enrollment', allowedActors: [ActorCode.ACT_04] },
];

export const STUDENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/student', icon: GraduationCap, section: 'Overview', allowedActors: [ActorCode.ACT_11] },
  { label: 'Timetable', href: '/student/timetable', icon: CalendarClock, section: 'Learning', allowedActors: [ActorCode.ACT_11] },
  { label: 'Attendance', href: '/student/attendance', icon: ClipboardList, section: 'Learning', allowedActors: [ActorCode.ACT_11] },
  { label: 'Assignments', href: '/student/assignments', icon: NotebookPen, section: 'Learning', allowedActors: [ActorCode.ACT_11] },
  { label: 'Results', href: '/student/results', icon: Award, section: 'Learning', allowedActors: [ActorCode.ACT_11] },
  { label: 'Documents & Transfer', href: '/student/documents', icon: FileText, section: 'Learning', allowedActors: [ActorCode.ACT_11] },
  { label: 'Fees & Payments', href: '/student/finance', icon: Wallet, section: 'Fees & Payments', allowedActors: [ActorCode.ACT_11] },
  { label: 'Announcements', href: '/student/announcements', icon: Megaphone, section: 'Communication', allowedActors: [ActorCode.ACT_11] },
  { label: 'Notifications', href: '/student/notifications', icon: Bell, section: 'Communication', allowedActors: [ActorCode.ACT_11] },
  { label: 'Requests & Complaints', href: '/student/requests', icon: MessagesSquare, section: 'Communication', allowedActors: [ActorCode.ACT_11] },
];

/** Graduates and former students: their records, no class pages. */
export const FORMER_STUDENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/student', icon: GraduationCap, section: 'Overview', allowedActors: [ActorCode.ACT_11] },
  { label: 'Academic History', href: '/student/results', icon: Award, section: 'My Records', allowedActors: [ActorCode.ACT_11] },
  { label: 'Documents', href: '/student/documents', icon: FileText, section: 'My Records', allowedActors: [ActorCode.ACT_11] },
  { label: 'Payment History', href: '/student/finance', icon: Wallet, section: 'My Records', allowedActors: [ActorCode.ACT_11] },
  { label: 'Notifications', href: '/student/notifications', icon: Bell, section: 'Communication', allowedActors: [ActorCode.ACT_11] },
];

export const SUPER_ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/admin/super', icon: ShieldCheck, section: 'Overview', allowedActors: [ActorCode.ACT_01] },
  { label: 'Activity History', href: '/admin/super/audit', icon: History, section: 'Security & Access', allowedActors: [ActorCode.ACT_01] },
  { label: 'Roles and Permissions', href: '/admin/super/roles', icon: KeyRound, section: 'Security & Access', allowedActors: [ActorCode.ACT_01] },
  { label: 'Security', href: '/admin/super/security', icon: Lock, section: 'Security & Access', allowedActors: [ActorCode.ACT_01] },
  { label: 'Backups', href: '/admin/super/backups', icon: Database, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
  { label: 'System Health', href: '/admin/super/telemetry', icon: Gauge, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
  { label: 'Sign-ins and Locked Accounts', href: '/admin/super/sessions', icon: Monitor, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
  { label: 'Connected Services', href: '/admin/super/integrations', icon: Plug, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
  { label: 'Email', href: '/admin/super/emails', icon: Megaphone, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
  { label: 'SMS', href: '/admin/super/sms', icon: MessageSquare, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
  { label: 'Translations', href: '/admin/super/translations', icon: Languages, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
  { label: 'Graduation Approval', href: '/admin/super/student-exit', icon: GraduationCap, section: 'Platform Operations', allowedActors: [ActorCode.ACT_01] },
];

export const TEACHER_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/teacher', icon: BookOpen, section: 'Overview', allowedActors: [ActorCode.ACT_08] },
  { label: 'Teaching Timetable', href: '/teacher/timetable', icon: CalendarClock, section: 'Teaching', allowedActors: [ActorCode.ACT_08] },
  { label: 'Attendance', href: '/teacher/attendance', icon: ClipboardList, section: 'Teaching', allowedActors: [ActorCode.ACT_08] },
  { label: 'Gradebook', href: '/teacher/gradebook', icon: Award, section: 'Teaching', allowedActors: [ActorCode.ACT_08] },
  { label: 'Assignments & Tasks', href: '/teacher/assignments', icon: NotebookPen, section: 'Teaching', allowedActors: [ActorCode.ACT_08] },
  { label: 'Grade Submissions', href: '/teacher/submissions', icon: ListChecks, section: 'Teaching', allowedActors: [ActorCode.ACT_08] },
  { label: 'Lesson Plans & Syllabus', href: '/teacher/lessons', icon: BookOpen, section: 'Teaching', allowedActors: [ActorCode.ACT_08] },
  { label: 'Student Notes', href: '/teacher/students', icon: Users, section: 'Teaching', allowedActors: [ActorCode.ACT_08] },
];

export const APPLICANT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/applicant', icon: FileSearch, section: 'Overview', allowedActors: [ActorCode.ACT_13] },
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
  [ActorCode.ACT_01]: { href: '/admin/super/keleme', focus: 'Security assistant' },
  [ActorCode.ACT_02]: { href: '/admin/keleme', focus: 'Operations assistant' },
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
  [ActorCode.ACT_14]: { href: '/it-support/keleme', focus: 'Tech assistant' },
  [ActorCode.ACT_15]: { href: '/board/keleme', focus: 'Board assistant' },
};

/** Single account entry shared by every actor: the unified profile page (info, settings, password, security, notifications). */
export const PROFILE_NAV_ITEM = { label: 'Profile', href: '/profile' } as const;
/** Messages between authorized users: one page shared by every actor. */
export const MESSAGES_NAV_ITEM = { label: 'Messages', href: '/messages' } as const;

const OVERVIEW_ROOTS = new Set(['/admin', '/admin/super', '/teacher', '/teacher/department', '/teacher/grade']);

/** localStorage key for the optional, user-chosen collapsed sidebar on desktop. */
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'mafed_sidebar_collapsed';

export interface NavSection {
  title: string;
  items: NavItem[];
}

/** Groups consecutive nav items by their `section` heading, preserving order. */
export function groupNavItems(items: NavItem[], fallbackTitle = 'Workspace'): NavSection[] {
  const sections: NavSection[] = [];
  for (const item of items) {
    const title = item.section || fallbackTitle;
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.items.push(item);
    else sections.push({ title, items: [item] });
  }
  return sections;
}

interface HoverTip {
  label: string;
  top: number;
  left: number;
}

export function AuthenticatedLayout({
  user,
  phone,
  children,
}: {
  user: AuthenticatedUser;
  /** Set when the server draws this frame: whether the visitor's device is a phone. */
  phone?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/dashboard';
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Expanded by default; collapsing is an explicit, remembered user preference (desktop only).
  const [collapsed, setCollapsed] = useState(false);
  const [hoverTip, setHoverTip] = useState<HoverTip | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useDialogKeys();
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1');
    } catch {
      // Storage unavailable (private mode): stay expanded.
    }
  }, []);

  const toggleCollapsed = () => {
    setHoverTip(null);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Unread count for the bell: one indexed count query. It is re-read when a notification arrives for this
  // user (live stream) or this tab marks notifications as read; never cached, so it is never stale.
  const unreadSeq = useRef(0);
  const loadUnreadCount = useCallback(() => {
    const seq = ++unreadSeq.current;
    fetch('/api/v1/notifications/unread-count', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (seq !== unreadSeq.current || !data) return;
        const count = typeof data.unreadCount === 'number' ? data.unreadCount : data?.data?.unreadCount;
        if (typeof count === 'number') setUnreadCount(count);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadUnreadCount();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, loadUnreadCount);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, loadUnreadCount);
  }, [loadUnreadCount]);
  useRealtimeSync(['notifications'], loadUnreadCount);

  // Unread messages for the sidebar: re-read when a conversation of this user changes (new message, read).
  const [unreadMessages, setUnreadMessages] = useState(0);
  const messagesSeq = useRef(0);
  const loadUnreadMessages = useCallback(() => {
    const seq = ++messagesSeq.current;
    fetch('/api/v1/messaging/unread-count', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const count = typeof data?.unreadCount === 'number' ? data.unreadCount : data?.data?.unreadCount;
        if (seq === messagesSeq.current && typeof count === 'number') setUnreadMessages(count);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadUnreadMessages();
  }, [loadUnreadMessages]);
  useRealtimeSync(['messages'], loadUnreadMessages);

  // On phones and tablets the menu is a drawer: focus moves into it, stays there and returns to the button; Escape
  // closes it and the page behind does not scroll.
  const asideRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const openMenu = useCallback(() => setSidebarOpen(true), []);
  useEffect(() => {
    if (!sidebarOpen) return;
    const aside = asideRef.current;
    // The button that opened it: the one in the header, or More at the bottom of a phone.
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : menuButtonRef.current;
    aside?.querySelector<HTMLElement>('[data-close-menu]')?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
      if (e.key !== 'Tab' || !aside) return;
      const stops = Array.from(aside.querySelectorAll<HTMLElement>('a[href], button')).filter((el) => el.offsetParent !== null);
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
      }
    };
    // Turning a tablet can bring the fixed sidebar back: the drawer must not keep the page locked.
    const wide = window.matchMedia?.('(min-width: 1024px)');
    const onWide = () => {
      if (wide?.matches) setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKey);
    wide?.addEventListener?.('change', onWide);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      wide?.removeEventListener?.('change', onWide);
      opener?.focus();
    };
  }, [sidebarOpen]);

  // Sections are fetched ahead only while their links can be seen: with the closed drawer a phone downloaded them all.
  // `phone` is the server's guess when it draws this frame; without it the screen is known from the first moment.
  const [wideScreen, setWideScreen] = useState(() => phone !== undefined ? !phone : typeof window !== 'undefined' && Boolean(window.matchMedia?.('(min-width: 1024px)')?.matches));
  useEffect(() => {
    const wide = window.matchMedia?.('(min-width: 1024px)');
    const update = () => setWideScreen(Boolean(wide?.matches));
    update();
    wide?.addEventListener?.('change', update);
    return () => wide?.removeEventListener?.('change', update);
  }, []);
  const menuVisible = wideScreen || sidebarOpen;
  // On a phone the menu starts out of sight: its forty rows are built when the page is ready and idle, or at once
  // when the reader opens it, and not while the page itself is being drawn.
  const [menuIdle, setMenuIdle] = useState(false);
  useEffect(() => {
    if (menuVisible || menuIdle) return;
    const build = () => startTransition(() => setMenuIdle(true));
    const timer = setTimeout(build, 3000);
    return () => clearTimeout(timer);
  }, [menuVisible, menuIdle]);
  const menuBuilt = menuVisible || menuIdle;

  // Close the mobile drawer and any tooltip on navigation.
  useEffect(() => {
    setSidebarOpen(false);
    setHoverTip(null);
  }, [pathname]);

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

    if (['Graduated', 'Transferred_Out', 'Withdrawn'].includes(user.studentStatus ?? '')) return FORMER_STUDENT_NAV_ITEMS;
    return (
      DEDICATED_NAV_BY_ACTOR[user.actorCode] ||
      CONSOLE_NAV_ITEMS.filter((item) => item.allowedActors.includes(user.actorCode))
    );
  }, [user.actorCode, user.studentStatus, effectiveActors]);

  const navSections = useMemo(() => groupNavItems(allowedNavItems), [allowedNavItems]);
  // Exactly one item is active: the one whose href is the longest match for the current path
  // (so a dashboard root such as /finance is not also highlighted on /finance/invoices).
  const activeNavHref = useMemo(() => {
    let best: string | null = null;
    for (const item of allowedNavItems) {
      const matches = pathname === item.href || (!OVERVIEW_ROOTS.has(item.href) && pathname.startsWith(`${item.href}/`));
      if (matches && (!best || item.href.length > best.length)) best = item.href;
    }
    return best;
  }, [allowedNavItems, pathname]);
  const navigableLabels = useMemo(() => {
    const labels: Record<string, string> = {
      [PROFILE_NAV_ITEM.href]: PROFILE_NAV_ITEM.label,
      [MESSAGES_NAV_ITEM.href]: MESSAGES_NAV_ITEM.label,
    };
    for (const item of allowedNavItems) labels[item.href] = item.label;
    return labels;
  }, [allowedNavItems]);

  const kelemeEntry = KELEME_NAV_BY_ACTOR[user.actorCode];
  // The sidebar Keleme card is kept for the Super Admin only (who also governs Keleme);
  // every actor reaches Keleme through the floating bottom-right assistant.
  const showSidebarKeleme = Boolean(kelemeEntry) && user.actorCode === ActorCode.ACT_01;
  const kelemeActive = Boolean(kelemeEntry && (pathname === kelemeEntry.href || pathname.startsWith(`${kelemeEntry.href}/`)));
  const profileActive = pathname === PROFILE_NAV_ITEM.href || pathname.startsWith(`${PROFILE_NAV_ITEM.href}/`);
  const messagesActive = pathname === MESSAGES_NAV_ITEM.href || pathname.startsWith(`${MESSAGES_NAV_ITEM.href}/`);
  const tr = useT();
  const roleLabel = tr(describeUserRole(user));
  const tabs = phoneTabs(user.actorCode, user.studentStatus, allowedNavItems.map((item) => item.href));
  const primaryHome = WORKSPACE_HOME_BY_ACTOR[user.actorCode];

  const handleLogout = async () => {
    await performServerLogoutAndCleanup();
    router.replace('/login');
  };

  // Tooltips are only needed when the desktop sidebar is collapsed to icons.
  const showTip = (label: string) => (e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>) => {
    if (!collapsed || typeof window === 'undefined' || window.innerWidth < 1024) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHoverTip({ label, top: rect.top + rect.height / 2, left: rect.right + 10 });
  };
  const hideTip = () => {
    setHoverTip(null);
    if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
  };
  // Resting on a link (not just passing over it) starts loading that page's data before the click.
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchSoon = (href: string) => {
    if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
    prefetchTimer.current = setTimeout(() => prefetchSection(href), 80);
  };

  // `lg:` variants apply the collapsed look on desktop only; the mobile drawer always shows labels.
  const hideWhenCollapsed = collapsed ? 'lg:hidden' : '';

  const navItemClass = (isActive: boolean) =>
    `ui-nav-item group relative flex items-center gap-3 rounded-lg px-3 py-2.5 lg:py-2 text-sm lg:text-[13px] leading-5 transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-stitch-gold-300/70 ${
      collapsed ? 'lg:justify-center lg:px-0' : ''
    } ${
      isActive
        ? 'bg-white/[0.12] text-white font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
        : 'text-slate-300 font-medium hover:bg-white/[0.07] hover:text-white'
    }`;

  const activeMarker = (isActive: boolean) =>
    isActive ? (
      <span aria-hidden="true" className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-stitch-gold-300" />
    ) : null;

  const iconClass = (isActive: boolean) =>
    `w-[18px] h-[18px] shrink-0 transition-colors ${isActive ? 'text-stitch-gold-300' : 'text-slate-400 group-hover:text-stitch-gold-300'}`;

  return (
    <AuthenticatedUserProvider user={user}>
    <div data-print-shell data-phone-shell data-phone-tabs={tabs ? '' : undefined} className="isolate min-h-screen bg-stitch-bg flex text-slate-900 font-sans">
      <PhoneTables />
      <AcademicBackground className={`${collapsed ? 'lg:left-[76px]' : 'lg:left-72'} max-md:hidden`} />
      {sidebarOpen && (
        <div
          data-print-hide
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        ref={asideRef}
        id="main-menu"
        data-print-hide
        role={sidebarOpen ? 'dialog' : undefined}
        aria-modal={sidebarOpen ? true : undefined}
        aria-label={tr('Main menu')}
        data-collapsed={collapsed ? 'true' : 'false'}
        className={`fixed lg:sticky top-0 left-0 z-50 h-[100dvh] w-72 max-w-[85vw] bg-stitch-primary text-white flex flex-col shrink-0 transition-[transform,width,visibility] duration-200 ease-out border-r border-white/10 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-72'
        } ${sidebarOpen ? 'translate-x-0 shadow-2xl' : 'invisible -translate-x-full lg:visible lg:translate-x-0'}`}
      >
        <div className={`h-16 px-4 flex items-center justify-between gap-2 border-b border-white/10 bg-[#07102E] shrink-0 ${collapsed ? 'lg:px-0 lg:justify-center' : ''}`}>
          <Link href={primaryHome?.href || '/profile'} className="flex items-center gap-2.5 min-w-0" aria-label={tr('MAFED Academy home')}>
            <div className="w-9 h-9 rounded-lg bg-white border border-white/25 p-0.5 flex items-center justify-center shrink-0 shadow-xs">
              <Image src="/images/mafed-crest.png" alt="MAFED Crest" width={28} height={32} className="w-7 h-8 object-contain" />
            </div>
            <div className={`min-w-0 ${hideWhenCollapsed}`}>
              <span className="font-heading font-bold text-sm tracking-tight text-white block leading-none">
                {tr('MAFED ACADEMY')}
              </span>
              <span className="text-[10px] text-stitch-gold-300 font-mono tracking-wider">
                {tr('School Management')}
              </span>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden flex h-10 w-10 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10"
            data-close-menu
            aria-label={tr('Close sidebar')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className={`px-4 pt-4 pb-1 shrink-0 ${hideWhenCollapsed}`}>
          <div className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-stitch-gold-300/90">
              {roleLabel ? tr('{0} Workspace', [roleLabel]) : tr('Workspace')}
            </span>
            <span className="block text-[11px] text-slate-300 truncate" title={user.scope}>{tr(user.scope)}</span>
          </div>
        </div>

        <div
          className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 space-y-5 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent]"
          onScroll={hideTip}
        >
          {menuBuilt && (
          <>
          {navSections.map((section) => (
            <div key={section.title}>
              <span className={`px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 block mb-1.5 ${hideWhenCollapsed}`}>
                {tr(section.title)}
              </span>
              {collapsed && <div aria-hidden="true" className="hidden lg:block mx-3 mb-2 border-t border-white/10" />}
              <nav className="space-y-0.5" aria-label={tr('{0} navigation', [tr(section.title)])}>
                {section.items.map((item) => {
                  const isActive = item.href === activeNavHref;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={menuVisible ? undefined : false}
                      onClick={() => setSidebarOpen(false)}
                      onMouseEnter={(e) => {
                        showTip(tr(item.label))(e);
                        if (!isActive) prefetchSoon(item.href);
                      }}
                      onMouseLeave={hideTip}
                      onTouchStart={() => prefetchSection(item.href)}
                      onFocus={(e) => {
                        showTip(tr(item.label))(e);
                        if (!isActive) prefetchSoon(item.href);
                      }}
                      onBlur={hideTip}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={collapsed ? tr(item.label) : undefined}
                      className={navItemClass(isActive)}
                    >
                      {activeMarker(isActive)}
                      <Icon className={iconClass(isActive)} aria-hidden="true" />
                      <span className={`flex-1 min-w-0 truncate ${hideWhenCollapsed}`} title={tr(item.label)}>{tr(item.label)}</span>
                      {item.badge && !item.section && !isActive && (
                        <span className={`ml-2 shrink-0 text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-stitch-crimson/60 text-white border border-white/15 ${hideWhenCollapsed}`}>
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ))}

          <div>
            <span className={`px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 block mb-1.5 ${hideWhenCollapsed}`}>
              {tr('Account')}
            </span>
            {collapsed && <div aria-hidden="true" className="hidden lg:block mx-3 mb-2 border-t border-white/10" />}
            <nav className="space-y-0.5" aria-label={tr('{0} navigation', [tr('Account')])}>
              <Link
                href={MESSAGES_NAV_ITEM.href}
                onClick={() => setSidebarOpen(false)}
                onMouseEnter={showTip(tr(MESSAGES_NAV_ITEM.label))}
                onMouseLeave={hideTip}
                onFocus={showTip(tr(MESSAGES_NAV_ITEM.label))}
                onBlur={hideTip}
                aria-current={messagesActive ? 'page' : undefined}
                aria-label={unreadMessages > 0 ? tr('Messages, {0} unread', [unreadMessages]) : undefined}
                className={navItemClass(messagesActive)}
                data-testid="messages-nav-entry"
              >
                {activeMarker(messagesActive)}
                <MessageSquare className={iconClass(messagesActive)} aria-hidden="true" />
                <span className={`flex-1 min-w-0 truncate ${hideWhenCollapsed}`}>{tr(MESSAGES_NAV_ITEM.label)}</span>
                {unreadMessages > 0 && (
                  <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-stitch-crimson text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadMessages > 99 ? '99+' : unreadMessages}
                  </span>
                )}
              </Link>
              <Link
                href={PROFILE_NAV_ITEM.href}
                onClick={() => setSidebarOpen(false)}
                onMouseEnter={showTip(tr(PROFILE_NAV_ITEM.label))}
                onMouseLeave={hideTip}
                onFocus={showTip(tr(PROFILE_NAV_ITEM.label))}
                onBlur={hideTip}
                aria-current={profileActive ? 'page' : undefined}
                className={navItemClass(profileActive)}
              >
                {activeMarker(profileActive)}
                <UserCircle className={iconClass(profileActive)} aria-hidden="true" />
                <span className={`flex-1 min-w-0 truncate ${hideWhenCollapsed}`}>{tr(PROFILE_NAV_ITEM.label)}</span>
              </Link>
            </nav>
          </div>
          </>
          )}
        </div>

        {kelemeEntry && showSidebarKeleme && (
          <div className={`px-3 pb-3 shrink-0 ${collapsed ? 'lg:px-2' : ''}`}>
            <Link
              href={kelemeEntry.href}
              onClick={() => setSidebarOpen(false)}
              onMouseEnter={showTip('Keleme AI Assistant')}
              onMouseLeave={hideTip}
              aria-current={kelemeActive ? 'page' : undefined}
              aria-label={`Keleme AI Assistant: ${kelemeEntry.focus}`}
              data-testid="keleme-nav-entry"
              className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
                collapsed ? 'lg:justify-center lg:px-0' : ''
              } ${
                kelemeActive
                  ? 'bg-[#540518] border-[#DFB478] shadow-lg'
                  : 'bg-white/[0.04] border-[#DFB478]/50 hover:bg-[#540518] hover:border-[#DFB478]'
              }`}
            >
              <span className="relative w-8 h-8 rounded-full bg-[#0B1843] border-2 border-[#DFB478] flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4 text-[#DFB478] transition-transform duration-300 group-hover:scale-110" />
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-[#540518] border-2 border-[#DFB478] rounded-full" />
              </span>
              <span className={`min-w-0 flex-1 ${hideWhenCollapsed}`}>
                <span className="block text-xs font-bold text-white leading-tight">Keleme AI Assistant</span>
                <span className="block text-[10px] text-[#DFB478] truncate">{kelemeEntry.focus}</span>
              </span>
            </Link>
          </div>
        )}

        <div className={`p-3 border-t border-white/10 bg-[#07102E] shrink-0 ${collapsed ? 'lg:px-2' : ''}`}>
          <div className={`flex items-center gap-3 ${collapsed ? 'lg:flex-col lg:gap-2' : ''}`}>
            <div
              className="w-9 h-9 rounded-full bg-stitch-crimson border border-stitch-gold-300/50 flex items-center justify-center font-bold text-xs text-white shrink-0"
              onMouseEnter={showTip(user.name)}
              onMouseLeave={hideTip}
            >
              {user.avatarInitials || user.name.substring(0, 2).toUpperCase()}
            </div>
            <div className={`flex-1 min-w-0 ${hideWhenCollapsed}`}>
              <div className="text-xs font-bold text-white truncate">{user.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{roleLabel}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              onMouseEnter={showTip(tr('Log Out'))}
              onMouseLeave={hideTip}
              aria-label={tr('Log Out')}
              className="ui-cta flex items-center gap-1 px-2 py-1 rounded-md border border-transparent text-red-300 hover:text-white hover:bg-red-500/25 hover:border-red-300/40 active:bg-red-500/35 text-[11px] font-semibold cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className={`ui-bold-stable ${hideWhenCollapsed}`} data-label={tr('Log Out')}>{tr('Log Out')}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-pressed={collapsed}
            aria-label={collapsed ? tr('Expand sidebar') : tr('Collapse sidebar')}
            onMouseEnter={showTip(tr('Expand sidebar'))}
            onMouseLeave={hideTip}
            className={`hidden lg:flex mt-2 w-full items-center gap-2 rounded-lg px-3 py-1.5 text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer ${
              collapsed ? 'justify-center px-0' : ''
            }`}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" aria-hidden="true" /> : <PanelLeftClose className="w-4 h-4" aria-hidden="true" />}
            {!collapsed && <span>{tr('Collapse sidebar')}</span>}
          </button>
        </div>
      </aside>

      {hoverTip && (
        <div
          data-print-hide
          role="tooltip"
          className="hidden lg:block fixed z-[60] -translate-y-1/2 pointer-events-none rounded-md border border-stitch-gold-300/60 bg-white px-2.5 py-1.5 text-xs font-semibold text-stitch-primary shadow-lg whitespace-nowrap"
          style={{ top: hoverTip.top, left: hoverTip.left }}
        >
          {hoverTip.label}
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <div data-print-hide className="contents">
          <ConsoleHeader
            user={user}
            unreadNotificationsCount={unreadCount}
            onLogout={handleLogout}
            onOpenMenu={openMenu}
            menuOpen={sidebarOpen}
            menuButtonRef={menuButtonRef}
            menuBelow={Boolean(tabs)}
          />
        </div>

        {/* Bottom padding keeps the last actions clear of the floating Keleme button. */}
        <main data-print-main className="flex-1 px-4 pt-4 pb-24 sm:px-6 sm:pt-6 lg:px-8 lg:pt-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {tabs && <PhoneTabBar tabs={tabs} pathname={pathname} menuOpen={sidebarOpen} onMore={openMenu} />}

      <div data-print-hide className="contents">
      <KelemeLauncher
        user={user}
        fullPageHref={kelemeEntry?.href}
        focus={kelemeEntry?.focus}
        navigableLabels={navigableLabels}
      />
      </div>
    </div>
    </AuthenticatedUserProvider>
  );
}
