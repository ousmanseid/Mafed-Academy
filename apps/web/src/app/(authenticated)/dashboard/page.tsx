'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Shield,
  Settings,
  FileText,
  Users,
  GraduationCap,
  DollarSign,
  BookOpen,
  LifeBuoy,
  Building,
  ShieldAlert,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ActorCode } from '@mafed/shared';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';

interface RolePortalHubEntry {
  actorCode: ActorCode | string;
  roleTitle: string;
  category: 'LEADERSHIP' | 'ADMINISTRATION' | 'ACADEMICS' | 'STUDENT_PARENT' | 'AUDIT';
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}

const PORTAL_ENTRIES: RolePortalHubEntry[] = [
  {
    actorCode: ActorCode.ACT_01,
    roleTitle: 'Super Administrator',
    category: 'LEADERSHIP',
    href: '/admin/super',
    icon: Shield,
    description: 'Infrastructure telemetry, identity policies, active lockouts & encrypted backups',
  },
  {
    actorCode: ActorCode.ACT_02,
    roleTitle: 'Administrator',
    category: 'ADMINISTRATION',
    href: '/admin',
    icon: Settings,
    description: 'Academic calendar, classroom facilities scheduling, and institutional notices',
  },
  {
    actorCode: ActorCode.ACT_03,
    roleTitle: 'School Director',
    category: 'LEADERSHIP',
    href: '/director',
    icon: FileText,
    description: 'Executive KPIs, institutional appeals, disciplinary sign-offs & staff tenure',
  },
  {
    actorCode: ActorCode.ACT_04,
    roleTitle: 'Registrar',
    category: 'ADMINISTRATION',
    href: '/registrar',
    icon: GraduationCap,
    description: 'Student registration roster, section assignments, transcripts & digital IDs',
  },
  {
    actorCode: ActorCode.ACT_05,
    roleTitle: 'Admissions Officer',
    category: 'ADMINISTRATION',
    href: '/admissions/portal',
    icon: Users,
    description: 'Prospective intake funnel, document verification & entrance examination scoring',
  },
  {
    actorCode: ActorCode.ACT_06,
    roleTitle: 'HR Officer',
    category: 'ADMINISTRATION',
    href: '/hr',
    icon: Users,
    description: 'Staff profiles, pedagogical credentials verification & leave approval requests',
  },
  {
    actorCode: ActorCode.ACT_07,
    roleTitle: 'Accountant / Finance',
    category: 'ADMINISTRATION',
    href: '/finance',
    icon: DollarSign,
    description: 'ETB tuition invoicing, Telebirr/CBE reconciliation & dual-signed receipts',
  },
  {
    actorCode: ActorCode.ACT_08,
    roleTitle: 'Teacher',
    category: 'ACADEMICS',
    href: '/teacher',
    icon: BookOpen,
    description: 'Assigned section roll call, continuous assessment gradebook & mark locking',
  },
  {
    actorCode: ActorCode.ACT_09,
    roleTitle: 'Department Head',
    category: 'ACADEMICS',
    href: '/department-head',
    icon: BookOpen,
    description: 'Curriculum review, section mark batch moderation & department analytics',
  },
  {
    actorCode: ActorCode.ACT_10,
    roleTitle: 'Head of Grade',
    category: 'ACADEMICS',
    href: '/grade-head',
    icon: Users,
    description: 'Cohort pastoral care, section balancing & disciplinary hearings docket',
  },
  {
    actorCode: ActorCode.ACT_11,
    roleTitle: 'Student',
    category: 'STUDENT_PARENT',
    href: '/student',
    icon: GraduationCap,
    description: 'Personal timetable, published term report card & digital ID card viewer',
  },
  {
    actorCode: ActorCode.ACT_12,
    roleTitle: 'Parent / Guardian',
    category: 'STUDENT_PARENT',
    href: '/parent',
    icon: Users,
    description: 'Multi-child progress dashboard, attendance alerts & tuition fee settlement',
  },
  {
    actorCode: ActorCode.ACT_14,
    roleTitle: 'IT Support Specialist',
    category: 'ADMINISTRATION',
    href: '/it-support',
    icon: LifeBuoy,
    description: 'Campus device inventory, first-tier credential resets & network monitoring',
  },
  {
    actorCode: ActorCode.ACT_15,
    roleTitle: 'School Board Member',
    category: 'LEADERSHIP',
    href: '/board',
    icon: Building,
    description: 'Read-only strategic fiduciary oversight, accreditation & quarterly board pack',
  },
  {
    actorCode: ActorCode.ACT_16,
    roleTitle: 'Auditor & Inspector',
    category: 'AUDIT',
    href: '/auditor',
    icon: ShieldAlert,
    description: 'Forensic inspection of integrity constraints, financial ledger & audit trail',
  },
];

export default function DashboardPortalHubPage() {
  const [activeCategory, setActiveCategory] = useState<string>('ALL');

  const filteredPortals = PORTAL_ENTRIES.filter((p) => {
    if (activeCategory === 'ALL') return true;
    return p.category === activeCategory;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <LayoutDashboard className="w-4 h-4" />
          <span>Unified Enterprise Navigation · MAFED Academy SMIS</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Institutional Role Portals & Workspaces
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Access your authorized workspace matching your official institutional designation (ACT-01 through ACT-16)
        </p>
      </div>

      {/* Pinned Privilege Banner */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_01}
        customNotice="Role-Based Security: Antigravity 5-layer authorization controls active. Users are granted strict least-privilege boundary access matching their appointed institutional role (UP-2)."
      />

      {/* Category Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'ALL', label: 'All Portals (15)' },
          { id: 'LEADERSHIP', label: 'Executive Leadership' },
          { id: 'ADMINISTRATION', label: 'Administrative & Staff' },
          { id: 'ACADEMICS', label: 'Teaching & Faculty' },
          { id: 'STUDENT_PARENT', label: 'Students & Parents' },
          { id: 'AUDIT', label: 'Auditor & Compliance' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveCategory(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeCategory === tab.id
                ? 'bg-stitch-primary text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Grid of All Role Consoles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredPortals.map((portal) => {
          const Icon = portal.icon;

          return (
            <Link
              key={portal.href}
              href={portal.href}
              className="p-5 rounded-2xl bg-white border border-stitch-border hover:border-stitch-gold hover:shadow-stitch-card transition-all flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-stitch-surface text-stitch-primary flex items-center justify-center border border-stitch-border group-hover:bg-stitch-gold group-hover:text-slate-900 transition-colors">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {portal.actorCode}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-slate-900 group-hover:text-stitch-primary transition-colors">
                  {portal.roleTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                  {portal.description}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-stitch-gold-700 group-hover:translate-x-1 transition-transform">
                <span>Enter Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
