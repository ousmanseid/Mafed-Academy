'use client';

import React, { useState } from 'react';
import { Megaphone, Plus, Search, Info } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore, type AnnouncementAudience } from '@/lib/use-admin-store';

const AUDIENCE_LABELS: Record<string, string> = {
  Public: 'Public (website and all users)',
  AllAuthenticated: 'All signed-in users',
  Role: 'Specific roles',
  Grade: 'Specific grade',
  Section: 'Specific section',
};

export default function AnnouncementsManagementPage() {
  const { announcements, createAnnouncementDraft, loadError, isLoaded } = useAdminStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState<AnnouncementAudience>('AllAuthenticated');
  const [pinned, setPinned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const query = searchTerm.toLowerCase();
  const filteredAnnouncements = announcements.filter((a) => {
    const matchesAudience = audienceFilter === 'ALL' || a.audienceScope === audienceFilter;
    const matchesSearch = a.title.toLowerCase().includes(query) || a.content.toLowerCase().includes(query);
    return matchesAudience && matchesSearch;
  });

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 5) {
      setFormError('The title must be at least 5 characters.');
      return;
    }
    if (content.trim().length < 10) {
      setFormError('The notice body must be at least 10 characters.');
      return;
    }
    setSubmitting(true);
    const result = await createAnnouncementDraft({ title, body: content, audienceScope: audience, pinned });
    setSubmitting(false);
    if (!result.ok) {
      setFormError(result.error || 'Announcement draft could not be saved.');
      return;
    }
    setShowAddModal(false);
    setTitle('');
    setContent('');
    setPinned(false);
    setNotice(
      `Draft "${title.trim()}" saved${result.id ? ` (ID ${result.id.slice(0, 8)})` : ''}. It will appear here once the Director publishes it.`,
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Megaphone className="w-4 h-4" />
            <span>MOD-13 · Institutional Noticeboard</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Institutional Notices & Announcements</h1>
          <p className="text-xs text-slate-500 mt-1">
            Published announcements, and drafts submitted for the Director&apos;s approval
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowAddModal(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Draft Notice</span>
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

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}

      <Card className="p-4 bg-stitch-surface border border-stitch-border flex items-start gap-2 text-xs text-slate-600">
        <Info className="w-4 h-4 text-stitch-gold shrink-0 mt-0.5" />
        <span>
          Administrators create drafts. Publishing and withdrawing announcements is done by the Director or Super Admin,
          so new drafts are not listed here until they are published.
        </span>
      </Card>

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by title or message..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <select
          value={audienceFilter}
          onChange={(e) => setAudienceFilter(e.target.value)}
          className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-hidden"
        >
          <option value="ALL">All audiences</option>
          <option value="Public">Public</option>
          <option value="AllAuthenticated">All signed-in users</option>
        </select>
      </Card>

      {isLoaded && filteredAnnouncements.length === 0 && !loadError && (
        <Card className="p-5 bg-white border-stitch-border text-xs text-slate-500">No published announcements match.</Card>
      )}

      {/* Announcements List */}
      <div className="space-y-3">
        {filteredAnnouncements.map((item) => (
          <Card key={item.id} className="p-5 bg-white border-stitch-border">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">{item.status}</span>
              </div>
              <p className="text-slate-600 text-xs leading-relaxed">{item.content}</p>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-2 flex-wrap">
                <span>
                  Audience: <strong className="text-slate-700">{AUDIENCE_LABELS[item.audienceScope] || item.audienceScope || '—'}</strong>
                </span>
                <span>•</span>
                <span>
                  Published: <strong className="text-slate-700 font-mono">{item.publishedAt || '—'}</strong>
                </span>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Modal: Draft Notice */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Draft an Announcement</h3>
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
                <label className="block font-bold text-slate-700 mb-1">Title * (min. 5 characters)</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Audience</label>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as AnnouncementAudience)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="AllAuthenticated">All signed-in users</option>
                  <option value="Public">Public (website and all users)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Notice body * (min. 10 characters)</label>
                <textarea
                  rows={4}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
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
                  Request pinning when published
                </label>
              </div>
              {formError && <div className="text-red-700 font-bold">{formError}</div>}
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
                  disabled={submitting}
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs disabled:opacity-60"
                >
                  {submitting ? 'Saving…' : 'Save Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
