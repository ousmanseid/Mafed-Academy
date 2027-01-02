'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import {
  Award, BookOpen, Briefcase, CalendarClock, CalendarDays, ClipboardCheck, ClipboardList, CreditCard, FileCheck, FileText, Gauge, Gavel, GraduationCap,
  Home, Inbox, KeyRound, Landmark, Laptop, ListChecks, Megaphone, Menu, Scale, Shield, Trophy, Users, Wallet, BadgeCheck, Building2, ChartColumn, History, type LucideIcon,
} from 'lucide-react';
import { ActorCode } from '@mafed/shared';
import Link from '@/components/ui/link';

export interface PhoneTab { label: string; href: string; icon: LucideIcon }
type Row = [label: string, href: string, icon: LucideIcon];

const tabs = (home: string, ...rows: Row[]): PhoneTab[] => [{ label: 'Home', href: home, icon: Home }, ...rows.map(([label, href, icon]) => ({ label, href, icon }))];

const STUDENT = tabs('/student', ['Results', '/student/results', Trophy], ['Fees', '/student/finance', Wallet], ['Timetable', '/student/timetable', CalendarClock]);
/** Somebody who left the school has no timetable. */
const FORMER = tabs('/student', ['Results', '/student/results', Trophy], ['Fees', '/student/finance', Wallet], ['Documents', '/student/documents', FileText]);
const TEACHER = tabs('/teacher', ['Attendance', '/teacher/attendance', ClipboardList], ['Gradebook', '/teacher/gradebook', Award], ['Timetable', '/teacher/timetable', CalendarClock]);

/** The pages each role opens most; everything else is under More. */
const BY_ACTOR: Partial<Record<ActorCode, PhoneTab[]>> = {
  [ActorCode.ACT_01]: tabs('/admin/super', ['Activity', '/admin/super/audit', History], ['Backups', '/admin/super/backups', FileCheck], ['Health', '/admin/super/telemetry', Gauge]),
  [ActorCode.ACT_02]: tabs('/admin', ['Timetables', '/admin/timetables', CalendarClock], ['Sections', '/admin/sections', Users], ['News', '/admin/announcements', Megaphone]),
  [ActorCode.ACT_03]: tabs('/director', ['Marks', '/director/marks', ClipboardCheck], ['Students', '/director/approvals', GraduationCap], ['Statistics', '/director/analytics', ChartColumn]),
  [ActorCode.ACT_04]: tabs('/registrar', ['Students', '/registrar/students', GraduationCap], ['Marks', '/registrar/results', ListChecks], ['Transcripts', '/registrar/transcripts', Award]),
  [ActorCode.ACT_05]: tabs('/admissions/portal', ['Applications', '/admissions/applicants', Inbox], ['Documents', '/admissions/documents', FileCheck], ['Decisions', '/admissions/decisions', BadgeCheck]),
  [ActorCode.ACT_06]: tabs('/hr', ['Employees', '/hr/employees', Briefcase], ['Leave', '/hr/leaves', CalendarDays], ['Vacancies', '/hr/vacancies', Building2]),
  [ActorCode.ACT_07]: tabs('/finance', ['Invoices', '/finance/invoices', FileText], ['Payments', '/finance/payments', CreditCard], ['Balances', '/finance/ledgers', BookOpen]),
  [ActorCode.ACT_08]: TEACHER,
  [ActorCode.ACT_09]: TEACHER,
  [ActorCode.ACT_10]: TEACHER,
  [ActorCode.ACT_11]: STUDENT,
  [ActorCode.ACT_12]: tabs('/parent', ['Results', '/parent/results', Trophy], ['Fees', '/parent/finance', Wallet], ['Timetable', '/parent/timetable', CalendarClock]),
  [ActorCode.ACT_14]: tabs('/it-support', ['Tickets', '/it-support/tickets', ClipboardList], ['Accounts', '/it-support/passwords', KeyRound], ['Computers', '/it-support/workstations', Laptop]),
  [ActorCode.ACT_15]: tabs('/board', ['Fees', '/board/fiduciary', Landmark], ['Resolutions', '/board/governance', Gavel], ['Policies', '/board/policies', Scale]),
};
const DEPARTMENT: PhoneTab = { label: 'Department', href: '/teacher/department', icon: Users };
const GRADE: PhoneTab = { label: 'My grade', href: '/teacher/grade', icon: Shield };

/**
 * The pages at the bottom of a phone. `allowed` holds the addresses of the reader's own menu: a page that is not in it
 * is never offered. A head of department or grade has that page in place of the timetable. Null when the menu has
 * no more than one page (an applicant).
 */
export function phoneTabs(actorCode: string, studentStatus: string | null | undefined, allowed: string[]): PhoneTab[] | null {
  let list = BY_ACTOR[actorCode as ActorCode];
  if (!list) return null;
  if (list === STUDENT && ['Graduated', 'Transferred_Out', 'Withdrawn'].includes(studentStatus ?? '')) list = FORMER;
  if (list === TEACHER) {
    const own = [DEPARTMENT, GRADE].filter((t) => allowed.includes(t.href));
    if (own.length) list = [...TEACHER.slice(0, 4 - own.length), ...own];
  }
  const shown = list.filter((t) => allowed.includes(t.href));
  return shown.length > 1 ? shown : null;
}

export function PhoneTabBar({ tabs, pathname, menuOpen, onMore }: { tabs: PhoneTab[]; pathname: string; menuOpen: boolean; onMore: () => void }) {
  const tr = useT();
  const active = tabs.find((t, i) => pathname === t.href || (i > 0 && pathname.startsWith(`${t.href}/`)));
  const item = (on: boolean) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] leading-none ${on ? 'font-bold text-stitch-primary' : 'font-medium text-slate-600'}`;
  const mark = (on: boolean) => `flex h-7 w-12 items-center justify-center rounded-full ${on ? 'bg-stitch-primary text-white' : ''}`;
  return (
    <nav aria-label={tr('Main pages')} data-print-hide data-testid="phone-tab-bar" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white px-1 pt-1 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t === active ? 'page' : undefined} className={item(t === active)}>
          <span className={mark(t === active)}><t.icon className="h-5 w-5" aria-hidden="true" /></span>{tr(t.label)}
        </Link>
      ))}
      <button type="button" onClick={onMore} aria-expanded={menuOpen} aria-controls="main-menu" className={item(!active)}>
        <span className={mark(!active)}><Menu className="h-5 w-5" aria-hidden="true" /></span>{tr('More')}
      </button>
    </nav>
  );
}
