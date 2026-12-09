'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  Building,
  BellRing,
  CheckCircle,
  Clock,
  Layers,
  Megaphone,
  ArrowRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { useAdminStore } from '@/lib/use-admin-store';

export default function AdministratorConsolePage() {
  const {
    facilities,
    announcements,
    metrics,
    terms,
  } = useAdminStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome />

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Link
          href="/admin/master-data"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Layers className="w-5 h-5 mx-auto text-stitch-primary group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Master Data</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">MOD-02 Catalog</span>
        </Link>
        <Link
          href="/admin/calendar"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Calendar className="w-5 h-5 mx-auto text-amber-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Calendar</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">2017 E.C.</span>
        </Link>
        <Link
          href="/admin/timetables"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Clock className="w-5 h-5 mx-auto text-blue-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Timetables</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">MOD-04 Matrix</span>
        </Link>
        <Link
          href="/admin/facilities"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Building className="w-5 h-5 mx-auto text-emerald-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Facilities</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">{facilities.length} Venues</span>
        </Link>
        <Link
          href="/admin/announcements"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Megaphone className="w-5 h-5 mx-auto text-purple-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Notices</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">MOD-13 Dispatch</span>
        </Link>
        <Link
          href="/admin/assets"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <CheckCircle className="w-5 h-5 mx-auto text-stitch-gold-700 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Assets</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">Equipment</span>
        </Link>
      </div>

      {/* Facility & Timetable Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Campus Facilities</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {metrics.operationalFacilities} / {metrics.totalFacilities}
            </span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Building className="w-3.5 h-3.5 text-slate-400" />
            <span>Classrooms, Labs & Auditoriums</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Term</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              Week {metrics.currentTermWeek}
            </span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Semester I</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>2017 E.C. Regular Calendar</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Published Notices</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{announcements.length}</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">MOD-13</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <BellRing className="w-3.5 h-3.5 text-slate-400" />
            <span>No live broadcast service connected</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Section Balance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {metrics.totalSections} Sections
            </span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Balanced</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>Awaiting live enrollment data</span>
          </div>
        </Card>
      </div>

      {/* Institutional Announcements (managed in /admin/announcements) */}
      <div>
        {/* Existing Announcements Feed */}
        <Card className="p-6 bg-white border-stitch-border">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BellRing className="w-4 h-4 text-stitch-gold-700" />
                Active Institutional Announcements
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Live broadcasts displayed across public website and authenticated role dashboards
              </p>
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
            {announcements.map((item) => (
              <div key={item.id} className="py-3.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-bold text-slate-900">{item.title}</span>
                    {item.pinned && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        PINNED
                      </span>
                    )}
                    <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-mono">
                      {item.announcementCode}
                    </span>
                  </div>
                  <p className="text-slate-600 text-xs mb-1.5 line-clamp-2">{item.content}</p>
                  <div className="flex items-center gap-2 text-slate-500 text-[11px]">
                    <span className="font-semibold text-stitch-gold-700">{item.audience}</span>
                    <span>•</span>
                    <span className="font-mono text-slate-400">{item.publishedAt}</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">
                  LIVE
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
