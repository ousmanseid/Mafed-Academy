'use client';

import React, { useState } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { Plus, Send, CheckCircle2, XCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audienceScope, setAudienceScope] = useState('AllAuthenticated');

  const handleSubmit = async (e: React.FormEvent, publishImmediately: boolean) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await createCircular({
        title: title.trim(),
        body: body.trim(),
        audienceScope,
        publishImmediately,
      });
      setFeedback(
        publishImmediately
          ? 'Official School Director circular published across institutional feed.'
          : 'Circular saved as Draft.',
      );
      setIsCreating(false);
      setTitle('');
      setBody('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save circular.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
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
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isCreating ? 'Cancel' : 'Issue Official Circular'}
        </Button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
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
              <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold cursor-pointer">
                <Send className="w-3.5 h-3.5 mr-1.5" /> Publish Now
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && circulars.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading institutional circulars...</span>
        </Card>
      ) : circulars.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No official circulars drafted or published yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {circulars.map((c) => (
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
                    <Button size="sm" onClick={() => void publishCircular(c.id)} className="bg-emerald-600 text-white text-xs font-bold cursor-pointer">
                      <Send className="w-3.5 h-3.5 mr-1" /> Publish
                    </Button>
                  )}
                  {c.status === 'Published' && (
                    <Button size="sm" variant="outline" onClick={() => void withdrawCircular(c.id)} className="text-red-700 border-red-200 text-xs font-bold cursor-pointer">
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Withdraw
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
