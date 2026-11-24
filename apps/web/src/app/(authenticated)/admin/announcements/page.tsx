'use client';

import React, { useState } from 'react';
import {
  Megaphone,
  Plus,
  Search,
  BellRing,
  Pin,
  CheckCircle,
  Archive,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';
import { AnnouncementItem } from '@/lib/admin-data';

export default function AnnouncementsManagementPage() {
  const { announcements, profile, publishAnnouncement, updateAnnouncementStatus } = useAdminStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState<AnnouncementItem['audience']>('ALL');
  const [priority, setPriority] = useState<AnnouncementItem['priority']>('ROUTINE');
  const [pinned, setPinned] = useState(false);

  const filteredAnnouncements = announcements.filter((a) => {
    const matchesAudience = audienceFilter === 'ALL' || a.audience === audienceFilter;
    const matchesSearch =
      a.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.announcementCode.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesAudience && matchesSearch;
  });

  const handleCreateAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return;

    publishAnnouncement({
      title,
      content,
      audience,
      priority,
      pinned,
      publishedBy: profile.fullName || 'Publisher not identified',
      status: 'PUBLISHED',
    });

    setShowAddModal(false);
    setTitle('');
    setContent('');
    setPinned(false);
    setNotice('This action is not connected to a live service. No announcement was broadcast.');
  };

  const handleArchive = (id: string) => {
    updateAnnouncementStatus(id, 'ARCHIVED');
    setNotice(`Announcement ${id}: this action is not connected to a live service. No record was archived.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Megaphone className="w-4 h-4" />
            <span>MOD-13 · Multi-Channel Broadcast & Institutional Noticeboard</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Institutional Notices, Broadcasts & Circulars Dispatch
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Publish official announcements targeted to students, parents, faculty, and public visitors
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Create Notice</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by code, title, or message..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={audienceFilter}
            onChange={(e) => setAudienceFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
          >
            <option value="ALL">All Target Audiences</option>
            <option value="STUDENTS">Students Only</option>
            <option value="PARENTS">Parents Only</option>
            <option value="FACULTY_STAFF">Faculty & Staff</option>
          </select>
        </div>
      </Card>

      {/* Announcements List */}
      <div className="space-y-3">
        {filteredAnnouncements.map((item) => (
          <Card key={item.id} className="p-5 bg-white border-stitch-border hover:shadow-xs transition-shadow">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1.5 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-stitch-gold-700">{item.announcementCode}</span>
                  <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  {item.pinned && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                      <Pin className="w-3 h-3" />
                      PINNED
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      item.priority === 'URGENT_NOTICE'
                        ? 'bg-red-100 text-red-800'
                        : item.priority === 'EMERGENCY_BROADCAST'
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.priority}
                  </span>
                </div>
                <p className="text-slate-600 text-xs leading-relaxed">{item.content}</p>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-2 flex-wrap">
                  <span>Audience: <strong className="text-slate-700">{item.audience}</strong></span>
                  <span>•</span>
                  <span>Published: <strong className="text-slate-700 font-mono">{item.publishedAt}</strong></span>
                  <span>•</span>
                  <span>Author: <strong className="text-slate-600">{item.publishedBy}</strong></span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {item.status === 'PUBLISHED' ? (
                  <button
                    type="button"
                    onClick={() => handleArchive(item.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Archive</span>
                  </button>
                ) : (
                  <span className="text-xs text-slate-400 font-medium">Archived</span>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Modal: Create Notice */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Create Official Broadcast Notice</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateAnnouncement} className="space-y-3 mt-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Headline / Notice Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Schedule for Midterm Examination Review"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Target Audience</label>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="ALL">All School Community</option>
                    <option value="STUDENTS">Students & Cohorts</option>
                    <option value="PARENTS">Parents & Guardians</option>
                    <option value="FACULTY_STAFF">Faculty & Teaching Staff</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="ROUTINE">Routine Notice</option>
                    <option value="URGENT_NOTICE">Urgent Notice</option>
                    <option value="EMERGENCY_BROADCAST">Emergency Broadcast</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Notice Body *</label>
                <textarea
                  rows={4}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Enter full notice body with details, dates, and instructions..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="pinNotice"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="rounded text-stitch-primary focus:ring-stitch-primary"
                />
                <label htmlFor="pinNotice" className="font-bold text-slate-700 cursor-pointer">
                  Pin to top of public and authenticated dashboards
                </label>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                >
                  Publish Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
