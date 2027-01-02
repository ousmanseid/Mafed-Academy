'use client';

import React, { useEffect, useState } from 'react';
import { readable } from '@/lib/display-text';
import { useDirectorStore } from '@/lib/use-director-store';
import { Plus, Send, XCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { FilterBar, inDateRange, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/lib/toast';
import { cachedJsonFetch } from '@/lib/client-cache';
import { confirmDialog } from '@/components/ui/confirm-dialog';

/** With "Mafed Academy: " in front it stays one SMS of 160 characters. The API checks it too. */
const SMS_MAX = 145;
type SmsMode = 'None' | 'Chosen' | 'Emergency';

const AUDIENCE_LABEL: Record<string, string> = {
  AllAuthenticated: 'Everyone signed in',
  Public: 'Public website & parents',
  Role: 'Staff & faculty',
  Grade: 'One grade',
};
const audienceLabel = (scope: string) => AUDIENCE_LABEL[scope] ?? readable(scope);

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
  const [grades, setGrades] = useState<Array<{ id: string; name: string }>>([]);
  const [gradeId, setGradeId] = useState('');
  const [smsMode, setSmsMode] = useState<SmsMode>('None');
  const [smsText, setSmsText] = useState('');
  const needsGrade = audienceScope === 'Grade';
  const canSms = audienceScope !== 'Role';

  useEffect(() => {
    if (!isCreating || !needsGrade || grades.length > 0) return;
    cachedJsonFetch<any>('/api/v1/academics/grades', { ttlMs: 300_000 })
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.data ?? []);
        setGrades(list.map((g: any) => ({ id: g.id, name: g.name })));
      })
      .catch(() => toast.error('The list of grades could not be loaded.'));
  }, [isCreating, needsGrade, grades.length]);

  const handleSubmit = async (e: React.FormEvent, publishImmediately: boolean) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    if (needsGrade && !gradeId) {
      toast.error('Choose the grade first.');
      return;
    }
    const sms = publishImmediately && canSms && smsMode !== 'None' ? { mode: smsMode, text: smsText.trim() } : undefined;
    if (sms && sms.text.length < 10) {
      toast.error('Write the SMS text first (at least 10 characters).');
      return;
    }
    if (sms?.mode === 'Emergency') {
      const go = await confirmDialog({
        title: 'Send an emergency SMS?',
        message: (
          <>
            Every verified guardian of this audience gets it, also those who did not choose SMS. It cannot be called back.
            <span className="mt-3 block rounded-lg bg-slate-50 p-3 text-slate-800">Mafed Academy: {sms.text}</span>
          </>
        ),
        confirmLabel: 'Send emergency SMS',
        tone: 'danger',
      });
      if (!go) return;
    }
    setSubmitting(true);
    try {
      await createCircular({
        title: title.trim(),
        body: body.trim(),
        audienceScope,
        ...(needsGrade ? { gradeId } : {}),
        publishImmediately,
        ...(sms ? { sms } : {}),
      });
      toast.success(
        publishImmediately
          ? 'Circular published.'
          : 'Circular saved as Draft.',
      );
      setIsCreating(false);
      setTitle('');
      setBody('');
      setAudienceScope('AllAuthenticated');
      setGradeId('');
      setSmsMode('None');
      setSmsText('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save circular.');
    } finally {
      setSubmitting(false);
    }
  };

  const filters = useFilters({ search: '', audience: '', status: '', from: '', to: '' });
  const { search, audience, status, from, to } = filters.applied;
  const visible = circulars.filter(
    (c) =>
      matchesSearch(search, c.title, c.bodySanitized) &&
      (!audience || c.audienceScope === audience) &&
      (!status || c.status === status) &&
      inDateRange(c.publishedAt || c.createdAt, from, to),
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Announcements
          </h1>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#8A5F38]" />
          {isCreating ? 'Cancel' : 'New circular'}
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
                <Input aria-label="Circular Title"
                  placeholder="e.g., Term 2 Examination Readiness Directive"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor="circular-audience" className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Target Audience</label>
                <select
                  id="circular-audience"
                  value={audienceScope}
                  onChange={(e) => setAudienceScope(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="AllAuthenticated">Everyone signed in</option>
                  <option value="Public">Public website &amp; parents</option>
                  <option value="Role">Staff &amp; Faculty</option>
                  <option value="Grade">One grade (students &amp; guardians)</option>
                </select>
                {needsGrade && (
                  <select
                    aria-label="Grade"
                    value={gradeId}
                    onChange={(e) => setGradeId(e.target.value)}
                    className="mt-2 w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="">Choose a grade</option>
                    {grades.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Message</label>
              <textarea
                aria-label="Message"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
                placeholder="Write the circular..."
                className="w-full p-3 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            {canSms && (
              <fieldset className="text-xs text-slate-700">
                <legend className="block text-[11px] font-bold text-slate-600 uppercase mb-1">SMS to guardians</legend>
                <div className="flex flex-col sm:flex-row gap-2 sm:gap-5">
                  {([
                    ['None', 'No SMS'],
                    ['Chosen', 'Guardians who chose SMS'],
                    ['Emergency', 'Emergency: all guardians'],
                  ] as Array<[SmsMode, string]>).map(([value, label]) => (
                    <label key={value} className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="radio" name="circular-sms" checked={smsMode === value} onChange={() => setSmsMode(value)} />
                      {label}
                    </label>
                  ))}
                </div>
                {smsMode !== 'None' && (
                  <div className="mt-2">
                    <textarea
                      aria-label="SMS text"
                      rows={2}
                      maxLength={SMS_MAX}
                      value={smsText}
                      onChange={(e) => setSmsText(e.target.value)}
                      placeholder="Short text for the SMS"
                      className="w-full p-3 rounded-lg border border-slate-200 text-xs"
                    />
                    <p className="text-slate-500">{SMS_MAX - smsText.length} characters left. The SMS is sent when you publish now, not with a draft.</p>
                  </div>
                )}
              </fieldset>
            )}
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

      {circulars.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Title or text' },
            { id: 'audience', type: 'select', label: 'Audience', allLabel: 'All audiences', options: optionsFrom(circulars, (c) => c.audienceScope, audienceLabel) },
            { id: 'status', type: 'select', label: 'Status', allLabel: 'All statuses', options: optionsFrom(circulars, (c) => c.status, readable) },
            { id: 'from', type: 'date', label: 'From' },
            { id: 'to', type: 'date', label: 'To' },
          ]}
        />
      )}

      {loading && circulars.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Loading...</span>
        </Card>
      ) : circulars.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No circulars yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map((c) => (
            <Card key={c.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {c.gradeName ?? audienceLabel(c.audienceScope)}
                    </span>
                    {c.sms && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {c.sms === 'Emergency' ? 'Emergency SMS' : 'With SMS'}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        c.status === 'Published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {readable(c.status)}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-2">{c.title}</h2>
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
