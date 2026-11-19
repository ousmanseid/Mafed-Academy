'use client';

import React, { useState } from 'react';
import {
  Settings,
  Calendar,
  Building,
  BellRing,
  PlusCircle,
  CheckCircle,
  Clock,
  Layers,
  MapPin,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface AnnouncementItem {
  id: string;
  title: string;
  audience: string;
  publishedAt: string;
  pinned: boolean;
}

const INITIAL_ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    id: 'ANC-001',
    title: 'Midterm Examination Schedule Released for Grades 9-12 (2017 E.C.)',
    audience: 'ALL (Students, Parents, Teachers)',
    publishedAt: 'Today, 08:00 AM',
    pinned: true,
  },
  {
    id: 'ANC-002',
    title: 'STEM Science Laboratory Facility Maintenance Window this Saturday',
    audience: 'Staff & Natural Science Faculty',
    publishedAt: 'Yesterday, 03:00 PM',
    pinned: false,
  },
  {
    id: 'ANC-003',
    title: 'Parent-Teacher Academic Progress Conference Registration Open',
    audience: 'Parents & Guardians',
    publishedAt: 'Nov 16, 10:00 AM',
    pinned: true,
  },
];

export default function AdministratorConsolePage() {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(INITIAL_ANNOUNCEMENTS);
  const [newTitle, setNewTitle] = useState('');
  const [newAudience, setNewAudience] = useState('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleCreateAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const newItem: AnnouncementItem = {
      id: `ANC-${Date.now().toString().slice(-3)}`,
      title: newTitle,
      audience: newAudience,
      publishedAt: 'Just now',
      pinned: false,
    };

    setAnnouncements([newItem, ...announcements]);
    setFeedback(`Announcement published to broadcast channel: "${newTitle}"`);
    setNewTitle('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Settings className="w-4 h-4" />
          <span>General School Operations & Facility Administration · ACT-02</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Administrator Operations Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Academic calendar configuration, campus facility scheduling, and institutional communications
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_02}
        customNotice="Administrator Mode: General operations, calendar, and facility management. Grade modifications and fiscal ledger entries remain strictly restricted to assigned academic and finance officers."
      />

      {/* Facility & Timetable Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Campus Facilities</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">42 / 44</span>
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
            <span className="text-2xl font-extrabold text-slate-900 font-heading">Week 9</span>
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
            <span>Institutional broadcasts active</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Section Balance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">32 Sections</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Balanced</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>Avg 38.7 students per section</span>
          </div>
        </Card>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Broadcast Announcement Publisher (MOD-13) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-6 bg-white border-stitch-border lg:col-span-1">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-1">
            <PlusCircle className="w-4 h-4 text-stitch-gold-700" />
            Publish Noticeboard Announcement
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Broadcast official notices to students, parents, and academic staff
          </p>

          <form onSubmit={handleCreateAnnouncement} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Notice Headline *</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Schedule for Grade 12 National Mock Exams..."
                className="w-full p-2.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Target Audience *</label>
              <select
                value={newAudience}
                onChange={(e) => setNewAudience(e.target.value)}
                className="w-full p-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 bg-white focus:outline-none"
              >
                <option value="ALL">All School Community (Public)</option>
                <option value="STUDENTS">Students & Section Groups</option>
                <option value="PARENTS">Parents & Guardians</option>
                <option value="STAFF">Faculty & Teaching Staff</option>
              </select>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs"
            >
              Publish Announcement (MOD-13)
            </button>
          </form>
        </Card>

        {/* Existing Announcements Feed */}
        <Card className="p-6 bg-white border-stitch-border lg:col-span-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-1">
            <BellRing className="w-4 h-4 text-stitch-gold-700" />
            Active Institutional Announcements
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Live broadcasts displayed across public website and authenticated role dashboards
          </p>

          <div className="divide-y divide-slate-100">
            {announcements.map((item) => (
              <div key={item.id} className="py-3.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-bold text-slate-900">{item.title}</span>
                    {item.pinned && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                        PINNED
                      </span>
                    )}
                  </div>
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
