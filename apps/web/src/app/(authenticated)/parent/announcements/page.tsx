'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import {
  Megaphone,
  Pin,
  Calendar,
  User,
  CheckCircle,
  FileText,
  Users,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

export default function ParentAnnouncementsPage() {
  const { announcements } = useParentStore();
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const categories = ['ALL', 'Academic', 'Parent-Teacher Meeting', 'Financial', 'Administrative'];

  const filteredAnnouncements =
    selectedCategory === 'ALL'
      ? announcements
      : announcements.filter((a) => a.category === selectedCategory);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Megaphone className="w-4 h-4 text-stitch-gold" />
            <span>Institutional Parent Communications &amp; Circulars</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Official School Circulars &amp; Notices
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Verified circulars published by the School Director, Academic Directorate, and Bursar Office
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Official Parent Circulars: Broadcasts issued to legal guardians and parents. All notices are signed and verified by executive institutional leadership."
      />

      {/* Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
              selectedCategory === cat
                ? 'bg-stitch-primary text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
            }`}
          >
            {cat === 'ALL' ? 'All Circulars' : cat}
          </button>
        ))}
      </div>

      {/* Circulars List */}
      <div className="space-y-4">
        {filteredAnnouncements.map((item) => (
          <Card
            key={item.id}
            className={`p-6 bg-white border-stitch-border transition-all shadow-2xs space-y-3 ${
              item.isPinned ? 'ring-2 ring-stitch-gold/40 border-stitch-gold/60' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {item.isPinned && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 rounded-full">
                    <Pin className="w-3 h-3 fill-amber-700 text-amber-700" />
                    Pinned Institutional Circular
                  </span>
                )}
                <span className="text-[11px] font-bold uppercase tracking-wider text-stitch-primary bg-stitch-surface border border-stitch-border px-2.5 py-0.5 rounded-lg">
                  {readable(item.category)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
                <Calendar className="w-3.5 h-3.5" />
                <span>{item.publishedDate}</span>
              </div>
            </div>

            <div>
              <h3 className="text-lg font-bold text-slate-900 font-heading">{item.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed mt-1.5 whitespace-pre-line">
                {item.content}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <User className="w-3.5 h-3.5 text-slate-400" />
                <span>Issued by: <strong className="text-slate-800">{item.authorName}</strong> ({item.authorRole})</span>
              </div>
              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Official Signature Verified
              </span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
