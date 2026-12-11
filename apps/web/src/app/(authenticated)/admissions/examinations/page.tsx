'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import { extractApiError } from '@/lib/api-error';
import { getAdmissionStatusBadgeClass, getReadableAdmissionStatus } from '@/lib/admissions-normalize';
import { CheckCircle2, AlertCircle, Edit3, RefreshCw, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface EntranceAssessment {
  score: number;
  isPassed: boolean;
  passThreshold: number;
  notes: string | null;
  recordedAt: string;
}

interface Candidate {
  id: string;
  applicationNumber: string;
  studentName: string;
  gradeLevel: string;
  status: string;
  assessment: EntranceAssessment | null;
}

const STATUS_FILTERS = [
  'ALL',
  'Submitted',
  'UnderReview',
  'NeedsCorrection',
  'ApprovedByAdmissions',
  'WaitingList',
  'PaymentVerified',
  'Enrolled',
  'Rejected',
];

function toCandidate(raw: any): Candidate {
  const personal = (raw?.personalInfo ?? raw?.personalInfoJson ?? {}) as Record<string, any>;
  const a = personal.entranceAssessment;
  return {
    id: String(raw?.id ?? ''),
    applicationNumber: String(raw?.applicationNumber ?? ''),
    studentName: String(raw?.studentName ?? raw?.applicantFullName ?? ''),
    gradeLevel: String(raw?.gradeLevel ?? raw?.targetGrade ?? ''),
    status: String(raw?.status ?? ''),
    assessment:
      a && typeof a.score === 'number'
        ? {
            score: a.score,
            isPassed: Boolean(a.isPassed),
            passThreshold: Number(a.passThreshold ?? 0),
            notes: typeof a.notes === 'string' ? a.notes : null,
            recordedAt: String(a.recordedAt ?? ''),
          }
        : null,
  };
}

/**
 * Entrance assessment docket. Candidates come from GET /api/v1/admissions/applications (search and status
 * filtered on the server); scores are stored by POST /api/v1/admissions/examinations, which records the
 * score on the application and evaluates it against the configured pass mark (BR-034).
 */
export default function AdmissionsExaminationsPage() {
  const { recordExamScore } = useAdmissionsStore();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [scoring, setScoring] = useState<Candidate | null>(null);
  const [scoreInput, setScoreInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const qs = new URLSearchParams();
      if (appliedSearch) qs.set('search', appliedSearch);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await fetch(`/api/v1/admissions/applications${qs.size ? `?${qs}` : ''}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(await extractApiError(res, 'Could not load applications.'));
      const body = await res.json().catch(() => null);
      const list = Array.isArray(body?.data) ? body.data : Array.isArray(body?.data?.data) ? body.data.data : [];
      setCandidates(list.map(toCandidate));
    } catch (e) {
      setCandidates([]);
      setLoadError(e instanceof Error ? e.message : 'Could not load applications.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, statusFilter]);

  useEffect(() => {
    void loadCandidates();
  }, [loadCandidates]);

  const openScoring = (c: Candidate) => {
    setScoring(c);
    setScoreInput(c.assessment ? String(c.assessment.score) : '');
    setNotesInput(c.assessment?.notes ?? '');
    setNotice(null);
  };

  const parsedScore = scoreInput.trim() === '' ? NaN : Number(scoreInput);
  const scoreValid = Number.isFinite(parsedScore) && parsedScore >= 0 && parsedScore <= 100;

  const handleSaveScore = async () => {
    if (!scoring || !scoreValid) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await recordExamScore(scoring.id, parsedScore, notesInput);
      const outcome = result?.data ?? result;
      const passed = typeof outcome?.isPassed === 'boolean' ? (outcome.isPassed ? 'passed' : 'below the pass mark') : null;
      setNotice({
        tone: 'ok',
        text: `Entrance score ${parsedScore} recorded for ${scoring.applicationNumber}${passed ? ` (${passed})` : ''}.`,
      });
      setScoring(null);
      await loadCandidates();
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : 'Failed to record the entrance score.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Entrance Evaluation · REQ-ADM-04
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">Entrance Assessment Scores</h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Record each candidate&apos;s entrance assessment score (0–100). The pass mark is set in system configuration.
          </p>
        </div>
      </div>

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`p-4 rounded-2xl text-xs flex items-center gap-3 border ${
            notice.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {notice.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {scoring && (
        <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900">
              Entrance score for {scoring.studentName} ({scoring.applicationNumber})
            </h3>
            <button onClick={() => setScoring(null)} className="text-xs text-slate-400 hover:text-slate-600 font-bold">
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entrance-score" className="block text-xs font-bold text-slate-700 mb-1">
                Assessment score (0 – 100)
              </label>
              <Input
                id="entrance-score"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={scoreInput}
                placeholder="Enter score"
                onChange={(e) => setScoreInput(e.target.value)}
                className="rounded-xl text-xs"
              />
              {scoreInput.trim() !== '' && !scoreValid && (
                <p className="text-[11px] text-rose-700 mt-1">Enter a number between 0 and 100.</p>
              )}
            </div>
            <div>
              <label htmlFor="entrance-notes" className="block text-xs font-bold text-slate-700 mb-1">
                Notes (optional, e.g. interview remarks)
              </label>
              <Input
                id="entrance-notes"
                type="text"
                maxLength={500}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                className="rounded-xl text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setScoring(null)} className="text-xs rounded-xl">
              Cancel
            </Button>
            <Button
              onClick={() => void handleSaveScore()}
              disabled={!scoreValid || saving}
              className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-xl"
            >
              {saving ? 'Saving…' : 'Save score'}
            </Button>
          </div>
        </Card>
      )}

      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h2 className="text-base font-serif font-black text-slate-900">Candidate Assessment Docket</h2>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setAppliedSearch(search.trim());
            }}
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Application number, name, e-mail or phone"
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-64 focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="py-1.5 px-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              {STATUS_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s === 'ALL' ? 'All statuses' : getReadableAdmissionStatus(s)}
                </option>
              ))}
            </select>
            <Button type="submit" className="text-xs h-8 px-3">
              Search
            </Button>
            <button
              type="button"
              onClick={() => void loadCandidates()}
              aria-label="Refresh"
              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </form>
        </div>

        {loadError && (
          <div role="alert" className="p-3 rounded-xl text-xs font-semibold border bg-rose-50 border-rose-200 text-rose-800">
            {loadError}
          </div>
        )}

        <Card className="bg-white border border-slate-200/80 rounded-3xl overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-bold uppercase text-[10px]">
              <tr>
                <th className="py-3 px-6">Application Ref</th>
                <th className="py-3 px-4">Candidate Name</th>
                <th className="py-3 px-4">Target Grade</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Entrance Score</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {loading && candidates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    Loading applications…
                  </td>
                </tr>
              ) : candidates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    No submitted applications match these filters.
                  </td>
                </tr>
              ) : (
                candidates.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-6 font-mono font-bold text-slate-900">{c.applicationNumber}</td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{c.studentName}</td>
                    <td className="py-3 px-4 text-slate-600">{c.gradeLevel}</td>
                    <td className="py-3 px-4">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${getAdmissionStatusBadgeClass(c.status)}`}>
                        {getReadableAdmissionStatus(c.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {c.assessment ? (
                        <span className="font-bold text-slate-900">
                          {c.assessment.score}
                          <span
                            className={`ml-2 text-[10px] font-bold ${c.assessment.isPassed ? 'text-emerald-700' : 'text-rose-700'}`}
                          >
                            {c.assessment.isPassed ? 'Pass' : 'Below pass mark'}
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Not evaluated</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-[220px] truncate" title={c.assessment?.notes ?? ''}>
                      {c.assessment?.notes || '—'}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <Button
                        onClick={() => openScoring(c)}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold rounded-lg px-2.5 py-1"
                      >
                        <Edit3 className="w-3 h-3 mr-1" />
                        {c.assessment ? 'Edit score' : 'Score'}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
