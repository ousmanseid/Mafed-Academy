'use client';

import React, { useState } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { Plus, Send, XCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';

export default function DirectorCircularsPage() {
  const {
    circulars,
    loading,
    error,
    createCircular,
    publishCircular,
    withdrawCircular,
  } = useDirectorStore();

  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [audienceFilter, setAudienceFilter] = useState<string>('ALL');

  const handleTransition = async (id: string, action: 'publish' | 'withdraw') => {
    if (busyId) return;
    setBusyId(id);
    try {
      if (action === 'publish') {
        await publishCircular(id);
        toast.success('Circular published.');
      } else {
        await withdrawCircular(id);
        toast.success('Circular withdrawn.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Unable to ${action} circular.`);
    } finally {
      setBusyId(null);
    }
  };

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audienceScope, setAudienceScope] = useState('AllAuthenticated');

  const handleSubmit = async (e: React.FormEvent, publishImmediately: boolean) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    try {
      await createCircular({
        title: title.trim(),
        body: body.trim(),
        audienceScope,
        publishImmediately,
      });
      toast.success(
        publishImmediately
          ? 'Official School Director circular published across institutional feed.'
          : 'Circular saved as Draft.',
      );
      setIsCreating(false);
      setTitle('');
      setBody('');
      setAudienceScope('AllAuthenticated');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save circular.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Executive Communications · MOD-13 / WF-15
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Official Director Circulars &amp; Directives
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Broadcast sanitized executive notices to faculty, families, students, or the public portal.
          </p>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#B07D4F]" />
          {isCreating ? 'Cancel' : 'Issue Official Circular'}
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isCreating && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Circular Title</label>
                <Input
                  placeholder="e.g., Term 2 Examination Readiness Directive"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Target Audience</label>
                <select
                  value={audienceScope}
                  onChange={(e) => setAudienceScope(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="AllAuthenticated">All Authenticated Users</option>
                  <option value="Public">Public Portal &amp; Parents</option>
                  <option value="Role">Staff &amp; Faculty</option>
                  <option value="Grade">Specific Grade Cohort</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Directive Body</label>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
                placeholder="Official executive announcement details..."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={(e) => handleSubmit(e, false)}
                className="text-xs font-bold cursor-pointer"
              >
                Save as Draft
              </Button>
              <Button type="submit" disabled={submitting} className="bg-[#0B1843] text-white text-xs font-bold cursor-pointer">
                <Send className="w-3.5 h-3.5 mr-1.5" /> Publish Now
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && circulars.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading institutional circulars...</span>
        </Card>
      ) : circulars.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No official circulars drafted or published yet.
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { value: 'ALL', label: 'All Audiences' },
              { value: 'AllAuthenticated', label: 'All Authenticated' },
              { value: 'Public', label: 'Public Portal & Parents' },
              { value: 'Role', label: 'Staff & Faculty' },
              { value: 'Grade', label: 'Grade Cohort' },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setAudienceFilter(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  audienceFilter === opt.value
                    ? 'bg-[#0B1843] text-white border-[#0B1843]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {circulars
            .filter((c) => audienceFilter === 'ALL' || c.audienceScope === audienceFilter)
            .map((c) => (
            <Card key={c.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {c.audienceScope}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        c.status === 'Published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-2">{c.title}</h3>
                  <p className="text-xs text-slate-600 mt-1">{c.bodySanitized}</p>
                </div>

                <div className="flex gap-2 shrink-0">
                  {c.status === 'Draft' && (
                    <Button
                      size="sm"
                      disabled={busyId === c.id}
                      onClick={() => void handleTransition(c.id, 'publish')}
                      className="bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5 mr-1" /> {busyId === c.id ? 'Publishing…' : 'Publish'}
                    </Button>
                  )}
                  {c.status === 'Published' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === c.id}
                      onClick={() => void handleTransition(c.id, 'withdraw')}
                      className="text-red-700 border-red-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> {busyId === c.id ? 'Withdrawing…' : 'Withdraw'}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
