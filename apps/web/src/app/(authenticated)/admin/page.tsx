'use client';

import React from 'react';
import Link from '@/components/ui/link';
import {
  Calendar,
  Building,
  BellRing,
  CheckCircle,
  Clock,
  Boxes,
  Layers,
  Megaphone,
  ArrowRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { SchoolYearLine } from '@/components/dashboards/system-desks';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { useAdminStore } from '@/lib/use-admin-store';
import { readable } from '@/lib/display-text';

export default function AdministratorConsolePage() {
  const {
    isLoaded,
    announcements,
    metrics,
    terms,
    profile,
  } = useAdminStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome icon={Calendar} accent="bronze" />

      <SchoolYearLine terms={terms} yearName={terms[0]?.academicYear || profile.academicYear} week={metrics.currentTermWeek} loaded={isLoaded} />

      <nav aria-label="Go to" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[
          { href: '/admin/master-data', label: 'Subjects', note: 'Master data', icon: Layers },
          { href: '/admin/sections', label: 'Sections', note: isLoaded ? `${metrics.totalSections} active` : '…', icon: CheckCircle },
          { href: '/admin/timetables', label: 'Timetables', note: 'Lesson schedules', icon: Clock },
          { href: '/admin/facilities', label: 'Rooms', note: isLoaded ? `${metrics.totalFacilities} on the campus` : '…', icon: Building },
          { href: '/admin/announcements', label: 'Notices', note: isLoaded ? `${announcements.length} published` : '…', icon: Megaphone },
          { href: '/admin/assets', label: 'Assets', note: 'Equipment', icon: Boxes },
        ].map(({ href, label, note, icon: Icon }) => (
          <Link key={href} href={href} className="flex items-center gap-3 rounded-xl border border-stitch-border bg-white p-4 hover:border-[#0B1843]">
            <Icon className="h-6 w-6 shrink-0 text-[#8A5F38]" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-slate-900">{label}</span>
              <span className="block text-xs text-slate-600">{note}</span>
            </span>
          </Link>
        ))}
      </nav>

      {/* Institutional Announcements (managed in /admin/announcements) */}
      <div>
        {/* Existing Announcements Feed */}
        <Card className="p-6 bg-white border-stitch-border">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BellRing className="w-4 h-4 text-stitch-gold-700" />
                Active Institutional Announcements
              </h2>
            </div>
            <Link
              href="/admin/announcements"
              className="text-xs font-bold text-stitch-primary hover:underline flex items-center gap-1"
            >
              <span>Manage All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-100">
            {announcements.length === 0 && <p className="py-4 text-sm text-slate-500">{isLoaded ? 'No announcement is published.' : 'Loading…'}</p>}
            {announcements.map((item) => (
              <div key={item.id} className="py-3.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-bold text-slate-900">{item.title}</span>
                  </div>
                  <p className="text-slate-600 text-xs mb-1.5 line-clamp-2">{item.content}</p>
                  <div className="flex items-center gap-2 text-slate-500 text-[11px]">
                    <span className="font-semibold text-stitch-gold-700">{readable(item.audienceScope) || '—'}</span>
                    <span>•</span>
                    <span className="font-mono text-slate-500">{item.publishedAt || '—'}</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">
                  {readable(item.status) || '—'}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
