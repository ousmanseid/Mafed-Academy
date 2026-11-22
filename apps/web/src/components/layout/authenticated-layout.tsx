'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  GraduationCap,
  LayoutDashboard,
  Users,
  Shield,
  BookOpen,
  DollarSign,
  FileText,
  Settings,
  Bell,
  LogOut,
  Menu,
  X,
  Search,
  CheckCircle,
  HelpCircle,
  ChevronDown,
  User,
  UserCheck,
  Calendar,
  Clock,
  Award,
  Megaphone,
  MessageSquare,
  QrCode,
  TrendingUp,
  Briefcase,
  Receipt,
  CreditCard,
  FileSpreadsheet,
  BarChart3,
  AlertTriangle,
  ShieldAlert,
  TrendingDown,
  Layers,
  PhoneCall,
  Building,
  Lock,
  Database,
  Activity,
  UserX,
  Globe,
  LifeBuoy,
  Monitor,
  Wifi,
  KeyRound,
  Printer,
  HardDrive,
  Server,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { ActorCode } from '@mafed/shared';
import { clearAllStudentState } from '@/lib/use-student-store';
import { ConsoleHeader } from './console-header';
import { KelemeDrawer } from './keleme-drawer';
import { Sparkles } from 'lucide-react';

const ACTOR_HOME_ROUTES: Record<string, string> = {
  [ActorCode.ACT_01]: '/admin/super',
  [ActorCode.ACT_02]: '/admin',
  [ActorCode.ACT_03]: '/director',
  [ActorCode.ACT_04]: '/registrar',
  [ActorCode.ACT_05]: '/admissions/portal',
  [ActorCode.ACT_06]: '/hr',
  [ActorCode.ACT_07]: '/finance',
  [ActorCode.ACT_08]: '/teacher',
  [ActorCode.ACT_09]: '/department-head',
  [ActorCode.ACT_10]: '/grade-head',
  [ActorCode.ACT_11]: '/student',
  [ActorCode.ACT_12]: '/parent',
  [ActorCode.ACT_13]: '/applicant',
  [ActorCode.ACT_14]: '/it-support',
  [ActorCode.ACT_15]: '/board',
  [ActorCode.ACT_16]: '/auditor',
};

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  actorCode: ActorCode | string;
  roleTitle: string;
  scope?: string;
  avatarInitials?: string;
}

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  allowedActors?: string[];
}

export const STUDENT_NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/student', icon: LayoutDashboard },
  { label: 'My Profile', href: '/student/profile', icon: User },
  { label: 'Timetable', href: '/student/timetable', icon: Calendar },
  { label: 'Attendance', href: '/student/attendance', icon: UserCheck },
  { label: 'Assignments', href: '/student/assignments', icon: BookOpen },
  { label: 'Examinations', href: '/student/examinations', icon: Clock },
  { label: 'Results', href: '/student/results', icon: Award },
  { label: 'Fees & Payments', href: '/student/finance', icon: DollarSign },
  { label: 'Announcements', href: '/student/announcements', icon: Megaphone },
  { label: 'Notifications', href: '/student/notifications', icon: Bell },
  { label: 'Requests & Complaints', href: '/student/requests', icon: MessageSquare },
  { label: 'Keleme Help', href: '/student/keleme', icon: Sparkles },
];

export const PARENT_NAV_ITEMS: NavItem[] = [
  { label: 'Family Dashboard', href: '/parent', icon: LayoutDashboard },
  { label: 'My Wards & Linking', href: '/parent/children', icon: Users },
  { label: 'Ward Attendance', href: '/parent/attendance', icon: UserCheck },
  { label: 'Academic Reports', href: '/parent/results', icon: Award },
  { label: 'Tuition & Fees', href: '/parent/finance', icon: DollarSign },
  { label: 'School Circulars', href: '/parent/announcements', icon: Megaphone },
  { label: 'Alerts & Messages', href: '/parent/notifications', icon: Bell },
  { label: 'Requests & Inquiries', href: '/parent/requests', icon: MessageSquare },
  { label: 'Keleme Family Help', href: '/parent/keleme', icon: Sparkles },
  { label: 'Parent Profile', href: '/parent/profile', icon: User },
];

export const REGISTRAR_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/registrar', icon: LayoutDashboard },
  { label: 'Student Roster', href: '/registrar/students', icon: Users },
  { label: 'Section Allocations', href: '/registrar/sections', icon: BookOpen },
  { label: 'Transcripts & Results', href: '/registrar/transcripts', icon: Award },
  { label: 'Digital ID Cards', href: '/registrar/id-cards', icon: QrCode },
  { label: 'Guardian Links', href: '/registrar/guardians', icon: UserCheck },
  { label: 'Matriculation Intake', href: '/registrar/admissions', icon: GraduationCap },
  { label: 'Academic Requests', href: '/registrar/requests', icon: MessageSquare },
  { label: 'Keleme Regulations', href: '/registrar/keleme', icon: Sparkles },
  { label: 'Registrar Profile', href: '/registrar/profile', icon: User },
];

export const DIRECTOR_NAV_ITEMS: NavItem[] = [
  { label: 'Executive Overview', href: '/director', icon: LayoutDashboard },
  { label: 'Executive Appeals', href: '/director/appeals', icon: Shield },
  { label: 'Leadership Appointments', href: '/director/appointments', icon: UserCheck },
  { label: 'Institutional Analytics', href: '/director/analytics', icon: TrendingUp },
  { label: 'Academic & Curriculum', href: '/director/curriculum', icon: BookOpen },
  { label: 'Faculty Governance', href: '/director/faculty', icon: Users },
  { label: 'Official Circulars', href: '/director/circulars', icon: Megaphone },
  { label: 'Strategic Inquiries', href: '/director/requests', icon: MessageSquare },
  { label: 'Keleme Strategy', href: '/director/keleme', icon: Sparkles },
  { label: 'Executive Profile', href: '/director/profile', icon: User },
];

export const ADMISSIONS_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/admissions/portal', icon: LayoutDashboard },
  { label: 'Campaign Operations', href: '/admissions/campaigns', icon: Calendar },
  { label: 'Applicant Intake Queue', href: '/admissions/applicants', icon: Users },
  { label: 'Document Verification', href: '/admissions/documents', icon: FileText },
  { label: 'Entrance Examinations', href: '/admissions/examinations', icon: Clock },
  { label: 'Transfer Clearances', href: '/admissions/transfers', icon: GraduationCap },
  { label: 'Decisions & Offers', href: '/admissions/decisions', icon: Award },
  { label: 'Applicant Inquiries', href: '/admissions/requests', icon: MessageSquare },
  { label: 'Keleme Intake Advisor', href: '/admissions/keleme', icon: Sparkles },
  { label: 'Admissions Profile', href: '/admissions/profile', icon: User },
];

export const HR_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/hr', icon: LayoutDashboard },
  { label: 'Employee Directory', href: '/hr/employees', icon: Users },
  { label: 'Job Vacancies', href: '/hr/vacancies', icon: Briefcase },
  { label: 'Candidate Pipeline', href: '/hr/candidates', icon: UserCheck },
  { label: 'Employment Contracts', href: '/hr/contracts', icon: FileText },
  { label: 'Leave Administration', href: '/hr/leaves', icon: Clock },
  { label: 'Pedagogical Credentials', href: '/hr/credentials', icon: Award },
  { label: 'Director Hiring Docket', href: '/hr/hiring', icon: Shield },
  { label: 'Keleme HR Advisor', href: '/hr/keleme', icon: Sparkles },
  { label: 'HR Officer Profile', href: '/hr/profile', icon: User },
];

export const FINANCE_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/finance', icon: LayoutDashboard },
  { label: 'Fee Tariffs & Schedules', href: '/finance/tariffs', icon: FileSpreadsheet, badge: 'BR-023' },
  { label: 'Student Invoices', href: '/finance/invoices', icon: Receipt },
  { label: 'Payment Verification', href: '/finance/payments', icon: CreditCard, badge: 'P-6' },
  { label: 'Official Receipts', href: '/finance/receipts', icon: CheckCircle },
  { label: 'Refunds & Adjustments', href: '/finance/refunds', icon: DollarSign, badge: 'D-55' },
  { label: 'Obligation Ledgers', href: '/finance/ledgers', icon: BookOpen },
  { label: 'Financial Reports', href: '/finance/reports', icon: BarChart3 },
  { label: 'Keleme Finance Advisor', href: '/finance/keleme', icon: Sparkles },
  { label: 'Accountant Profile', href: '/finance/profile', icon: User },
];

export const TEACHER_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/teacher', icon: LayoutDashboard },
  { label: 'Teaching Timetable', href: '/teacher/timetable', icon: Calendar },
  { label: 'Period Attendance', href: '/teacher/attendance', icon: Clock, badge: 'BR-010' },
  { label: 'Classroom Gradebook', href: '/teacher/gradebook', icon: Award, badge: 'BR-004' },
  { label: 'Assignments & Tasks', href: '/teacher/assignments', icon: BookOpen },
  { label: 'Submissions Grading', href: '/teacher/submissions', icon: CheckCircle },
  { label: 'Lesson Plans & Syllabus', href: '/teacher/lessons', icon: FileSpreadsheet },
  { label: 'Student Pastoral Notes', href: '/teacher/students', icon: Users },
  { label: 'Keleme Lesson Planner', href: '/teacher/keleme', icon: Sparkles },
  { label: 'Teacher Profile', href: '/teacher/profile', icon: User },
];

export const DEPT_HEAD_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/department-head', icon: LayoutDashboard },
  { label: 'Mark Moderation Docket', href: '/department-head/moderation', icon: CheckCircle, badge: 'BR-005' },
  { label: 'Curriculum & Syllabi', href: '/department-head/curriculum', icon: BookOpen },
  { label: 'Lesson Plan Reviews', href: '/department-head/lesson-reviews', icon: FileSpreadsheet },
  { label: 'Department Faculty', href: '/department-head/faculty', icon: Users },
  { label: 'Teaching Timetables', href: '/department-head/timetables', icon: Calendar },
  { label: 'Assessment Analytics', href: '/department-head/analytics', icon: BarChart3 },
  { label: 'Academic Discrepancies', href: '/department-head/discrepancies', icon: AlertTriangle },
  { label: 'Keleme Curriculum Copilot', href: '/department-head/keleme', icon: Sparkles },
  { label: 'Department Head Profile', href: '/department-head/profile', icon: User },
];

export const GRADE_HEAD_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/grade-head', icon: LayoutDashboard },
  { label: 'Disciplinary & Pastoral Cases', href: '/grade-head/cases', icon: ShieldAlert, badge: 'WF-08' },
  { label: 'Cohort Academic Consensus', href: '/grade-head/academics', icon: CheckCircle, badge: 'BR-005' },
  { label: 'Academic Probation & At-Risk', href: '/grade-head/probation', icon: TrendingDown, badge: 'GPA < 2.0' },
  { label: 'Cross-Section Attendance', href: '/grade-head/attendance', icon: Clock, badge: 'BR-010' },
  { label: 'Section Balancing Roster', href: '/grade-head/sections', icon: Layers },
  { label: 'House Points & Prefects', href: '/grade-head/houses', icon: Award },
  { label: 'Parent Conferences Docket', href: '/grade-head/conferences', icon: PhoneCall },
  { label: 'Keleme Pastoral Advisor', href: '/grade-head/keleme', icon: Sparkles },
  { label: 'Head of Grade Profile', href: '/grade-head/profile', icon: User },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/admin', icon: LayoutDashboard },
  { label: 'Academic Master Data', href: '/admin/master-data', icon: Layers, badge: 'MOD-02' },
  { label: 'Academic Calendar & Terms', href: '/admin/calendar', icon: Calendar, badge: '2017 E.C.' },
  { label: 'Master Timetable Matrix', href: '/admin/timetables', icon: Clock, badge: 'MOD-04' },
  { label: 'Campus Facilities & Labs', href: '/admin/facilities', icon: Building, badge: '44 Facilities' },
  { label: 'Section Capacity & Rosters', href: '/admin/sections', icon: Users },
  { label: 'Announcements & Notices', href: '/admin/announcements', icon: Megaphone, badge: 'MOD-13' },
  { label: 'Asset & Equipment Issuance', href: '/admin/assets', icon: CheckCircle },
  { label: 'Keleme Operations Copilot', href: '/admin/keleme', icon: Sparkles },
  { label: 'Administrator Profile', href: '/admin/profile', icon: User },
];

export const SUPER_ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/admin/super', icon: Shield, badge: 'ACT-01' },
  { label: 'Audit Trail & Forensic Logs', href: '/admin/super/audit', icon: FileText, badge: 'SC-21' },
  { label: 'RBAC Roles & Permissions', href: '/admin/super/roles', icon: Users, badge: '15 Roles' },
  { label: 'Security & Cryptographic Keys', href: '/admin/super/security', icon: Lock },
  { label: 'Database Backups & Disaster', href: '/admin/super/backups', icon: Database, badge: 'Neon PG' },
  { label: 'Infrastructure Telemetry', href: '/admin/super/telemetry', icon: Activity, badge: '99.98%' },
  { label: 'Lockouts & Session Controls', href: '/admin/super/sessions', icon: UserX, badge: 'SC-02' },
  { label: 'API Integrations & Webhooks', href: '/admin/super/integrations', icon: Globe },
  { label: 'Keleme Security Copilot', href: '/admin/super/keleme', icon: Sparkles },
  { label: 'Super Admin Profile', href: '/admin/super/profile', icon: User },
];

export const IT_SUPPORT_NAV_ITEMS: NavItem[] = [
  { label: 'Overview Console', href: '/it-support', icon: LayoutDashboard, badge: 'ACT-14' },
  { label: 'Helpdesk & Incidents', href: '/it-support/tickets', icon: LifeBuoy, badge: 'MOD-15' },
  { label: 'Campus Workstations', href: '/it-support/workstations', icon: Monitor, badge: '88 Nodes' },
  { label: 'Network & Connectivity', href: '/it-support/network', icon: Wifi, badge: 'Ethio Fiber' },
  { label: 'Credential & MFA Resets', href: '/it-support/passwords', icon: KeyRound, badge: 'SC-05' },
  { label: 'Audio-Visual & Peripherals', href: '/it-support/hardware', icon: Printer },
  { label: 'Software & Lab Licenses', href: '/it-support/software', icon: HardDrive },
  { label: 'Infrastructure Telemetry', href: '/it-support/telemetry', icon: Server, badge: 'LAN/UPS' },
  { label: 'Keleme IT Diagnostics', href: '/it-support/keleme', icon: Sparkles },
  { label: 'IT Support Profile', href: '/it-support/profile', icon: User },
];

export const BOARD_NAV_ITEMS: NavItem[] = [
  { label: 'Executive Review', href: '/board', icon: LayoutDashboard, badge: 'ACT-15' },
  { label: 'Fiduciary & Accounts', href: '/board/fiduciary', icon: DollarSign, badge: 'ETB 14.8M' },
  { label: 'Academic Benchmarks', href: '/board/academics', icon: Award, badge: '98.6% MoE' },
  { label: 'Resolutions & Minutes', href: '/board/governance', icon: FileText, badge: 'Quorum 7' },
  { label: 'Policy Ratification', href: '/board/policies', icon: CheckCircle, badge: 'BR-023' },
  { label: 'Expulsion Ratification', href: '/board/expulsions', icon: ShieldAlert, badge: 'Statutory' },
  { label: 'Capital Projects & Capex', href: '/board/strategic', icon: Building, badge: 'Phase 2' },
  { label: 'Accreditation Standing', href: '/board/accreditation', icon: Shield, badge: 'Level 4' },
  { label: 'Keleme Board Advisor', href: '/board/keleme', icon: Sparkles },
  { label: 'Trustee Dossier', href: '/board/profile', icon: User },
];

export const CONSOLE_NAV_ITEMS: NavItem[] = [
  { label: 'Super Admin Console', href: '/admin/super', icon: Shield, allowedActors: [ActorCode.ACT_01] },
  { label: 'System Administration', href: '/admin', icon: Settings, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_02] },
  { label: 'Director Workspace', href: '/director', icon: FileText, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_03] },
  { label: 'Registrar Docket', href: '/registrar', icon: Users, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_04] },
  { label: 'Admissions Screening', href: '/admissions/portal', icon: GraduationCap, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_05] },
  { label: 'Human Resources', href: '/hr', icon: Users, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_06] },
  { label: 'Finance & Billing', href: '/finance', icon: DollarSign, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_07] },
  { label: 'Teacher Classroom', href: '/teacher', icon: BookOpen, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_08] },
  { label: 'Department Head', href: '/department-head', icon: BookOpen, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_09] },
  { label: 'Head of Grade', href: '/grade-head', icon: Users, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_10] },
  { label: 'Student Portal', href: '/student', icon: GraduationCap, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_11] },
  { label: 'Parent Portal', href: '/parent', icon: Users, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_12] },
  { label: 'Applicant Status & Uploads', href: '/applicant', icon: FileText, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_13] },
  { label: 'IT Support & Health', href: '/it-support', icon: Settings, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_14] },
  { label: 'School Board Review', href: '/board', icon: FileText, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_15] },
  { label: 'Auditor Inspection', href: '/auditor', icon: Shield, allowedActors: [ActorCode.ACT_01, ActorCode.ACT_16] },
];

export interface AuthenticatedLayoutProps {
  user: AuthenticatedUser;
  children: React.ReactNode;
  onOpenCommandPalette?: () => void;
  onOpenNotifications?: () => void;
}

export const AuthenticatedLayout: React.FC<AuthenticatedLayoutProps> = ({
  user,
  children,
  onOpenCommandPalette,
  onOpenNotifications,
}) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [kelemeOpen, setKelemeOpen] = useState(false);
  const pathname = usePathname();

  const isAllowed = (item: NavItem): boolean => {
    if (!item.allowedActors || item.allowedActors.length === 0) return true;
    return (
      item.allowedActors.includes(user.actorCode) ||
      user.actorCode === ActorCode.ACT_01 ||
      user.actorCode === 'ACT-01'
    );
  };

  const allowedNavItems = CONSOLE_NAV_ITEMS.filter(isAllowed);
  const isStudent = user.actorCode === ActorCode.ACT_11 || user.actorCode === 'ACT-11';
  const isParent = user.actorCode === ActorCode.ACT_12 || user.actorCode === 'ACT-12';
  const isRegistrar = user.actorCode === ActorCode.ACT_04 || user.actorCode === 'ACT-04';
  const isDirector = user.actorCode === ActorCode.ACT_03 || user.actorCode === 'ACT-03';
  const isAdmissions = user.actorCode === ActorCode.ACT_05 || user.actorCode === 'ACT-05';
  const isHr = user.actorCode === ActorCode.ACT_06 || user.actorCode === 'ACT-06';
  const isFinance = user.actorCode === ActorCode.ACT_07 || user.actorCode === 'ACT-07';
  const isTeacher = user.actorCode === ActorCode.ACT_08 || user.actorCode === 'ACT-08';
  const isDeptHead = user.actorCode === ActorCode.ACT_09 || user.actorCode === 'ACT-09';
  const isGradeHead = user.actorCode === ActorCode.ACT_10 || user.actorCode === 'ACT-10';
  const isAdmin = user.actorCode === ActorCode.ACT_02 || user.actorCode === 'ACT-02';
  const isItSupport = user.actorCode === ActorCode.ACT_14 || user.actorCode === 'ACT-14';
  const isBoard = user.actorCode === ActorCode.ACT_15 || user.actorCode === 'ACT-15';
  const navItems = isStudent
    ? STUDENT_NAV_ITEMS
    : isParent
    ? PARENT_NAV_ITEMS
    : isRegistrar
    ? REGISTRAR_NAV_ITEMS
    : isDirector
    ? DIRECTOR_NAV_ITEMS
    : isAdmissions
    ? ADMISSIONS_NAV_ITEMS
    : isHr
    ? HR_NAV_ITEMS
    : isFinance
    ? FINANCE_NAV_ITEMS
    : isTeacher
    ? TEACHER_NAV_ITEMS
    : isDeptHead
    ? DEPT_HEAD_NAV_ITEMS
    : isGradeHead
    ? GRADE_HEAD_NAV_ITEMS
    : isAdmin
    ? ADMIN_NAV_ITEMS
    : isItSupport
    ? IT_SUPPORT_NAV_ITEMS
    : isBoard
    ? BOARD_NAV_ITEMS
    : allowedNavItems;

  const handleSignOut = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('mafed_user_session');
      localStorage.removeItem('mafed_saved_identifier');
      clearAllStudentState();
      window.location.href = '/login';
    }
  };

  return (
    <div className="min-h-screen bg-stitch-surface flex flex-col md:flex-row">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden backdrop-blur-sm"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Primary Sidebar (#0C3B2E) */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-72 bg-stitch-primary text-white flex flex-col justify-between transition-transform duration-200 border-r border-stitch-primary-700 shadow-2xl',
          'md:static md:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex flex-col flex-1 overflow-y-auto">
          {/* Brand Header */}
          <div className="p-5 border-b border-stitch-primary-700/80 flex items-center justify-between">
            <Link href={ACTOR_HOME_ROUTES[user.actorCode] || '/login'} className="flex items-center gap-3 group">
              <div className="w-10 h-10 rounded-lg bg-[#08261E] border border-white/20 text-[#D99B26] flex items-center justify-center font-serif font-black text-xl shadow-md group-hover:scale-105 transition-transform">
                M
              </div>
              <div>
                <span className="block text-base font-serif font-black tracking-wider text-white leading-tight">
                  MAFED ACADEMY
                </span>
                <span className="block text-[9px] font-bold uppercase tracking-[0.2em] text-[#D99B26] leading-none mt-0.5">
                  SMIS Enterprise
                </span>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="p-1.5 rounded-lg text-stitch-primary-200 hover:text-white md:hidden"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1 flex-1">
            <div className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-stitch-primary-300">
              {isStudent
                ? 'Student Learning Portal'
                : isParent
                ? 'Parent & Guardian Portal'
                : isRegistrar
                ? 'Registrar Academic Docket'
                : isDirector
                ? 'Executive Director Office'
                : isAdmissions
                ? 'Admissions & Intake Directorate'
                : isHr
                ? 'Human Resources Directorate'
                : isFinance
                ? 'Bursar & Finance Directorate'
                : isTeacher
                ? 'Faculty & Academic Instruction'
                : isDeptHead
                ? 'Academic Department Directorate'
                : isGradeHead
                ? 'Cohort Pastoral & Grade Directorate'
                : isAdmin
                ? 'Operations & Facilities Directorate'
                : 'Role Workspaces & Consoles'}
            </div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    'flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all select-none',
                    isActive
                      ? 'bg-stitch-gold text-slate-900 font-bold shadow-stitch-gold'
                      : 'text-stitch-primary-100 hover:bg-stitch-primary-700/60 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={cn('w-4 h-4 shrink-0', isActive ? 'text-slate-900' : 'text-stitch-gold')} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded-md text-[10px] font-bold',
                        isActive ? 'bg-slate-900 text-white' : 'bg-stitch-primary-900 text-stitch-gold'
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* User Profile & Sign Out Footer */}
        <div className="p-4 border-t border-stitch-primary-700/80 bg-stitch-primary-900/60 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-stitch-gold text-slate-900 flex items-center justify-center font-bold text-xs shrink-0 shadow-sm">
              {user.avatarInitials || user.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <span className="block text-xs font-bold text-white truncate">{user.name}</span>
              <span className="block text-[10px] text-stitch-primary-200 truncate">{user.roleTitle}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="p-2 rounded-lg text-stitch-primary-200 hover:text-red-400 hover:bg-stitch-primary-800 transition-colors"
            title="Sign Out Workspace"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Navbar Header */}
        <ConsoleHeader
          user={user}
          onOpenSidebar={() => setSidebarOpen(true)}
          onOpenCommandPalette={onOpenCommandPalette}
          onOpenNotifications={onOpenNotifications}
          onOpenKeleme={() => setKelemeOpen(true)}
        />

        {/* Workspace Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>

        {/* Floating Keleme AI Assistant Button */}
        <button
          type="button"
          onClick={() => setKelemeOpen(true)}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2 px-4 py-3 rounded-2xl bg-stitch-primary text-white shadow-xl hover:bg-stitch-primary-800 border border-stitch-primary-600 transition-all hover:scale-105 active:scale-95 group"
          title="Open Keleme AI Assistant"
        >
          <div className="w-6 h-6 rounded-lg bg-stitch-gold text-slate-900 flex items-center justify-center font-bold">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <span className="font-heading font-bold text-xs tracking-wide">Ask Keleme</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-stitch-primary-900 text-stitch-gold font-bold">
            AI
          </span>
        </button>

        {/* Keleme Grounded AI Assistant Drawer (UP-11, MOD-14) */}
        <KelemeDrawer
          isOpen={kelemeOpen}
          onClose={() => setKelemeOpen(false)}
          userRole={user.actorCode}
          userName={user.name}
        />
      </div>
    </div>
  );
};
