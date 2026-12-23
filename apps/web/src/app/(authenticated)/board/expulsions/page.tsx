'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import Link from 'next/link';
import { ArrowLeft, AlertTriangle, Scale, Gavel } from 'lucide-react';
import { FilterBar, matchesSearch, optionsFrom, useFilters } from '@/components/ui/filter-bar';
import { Card } from '@/components/ui/card';
import { useBoardStore, EXPULSION_OUTCOME_LABELS, type ExpulsionOutcome } from '@/lib/use-board-store';

function DecisionForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const { ratifyExpulsionCase } = useBoardStore();
  const [outcome, setOutcome] = useState<ExpulsionOutcome>('RATIFIED_EXPULSION');
  const [decisionNumber, setDecisionNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!decisionNumber.trim()) {
      setError('A decision number is required.');
      return;
    }
    setSubmitting(true);
    const result = await ratifyExpulsionCase(caseId, outcome, decisionNumber, notes);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error || 'Decision could not be recorded.');
      return;
    }
    onDone();
  };

  return (
    <form onSubmit={submit} className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
      <div>
        <label className="block font-bold text-slate-700 mb-1">Board determination</label>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value as ExpulsionOutcome)}
          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
        >
          {(Object.keys(EXPULSION_OUTCOME_LABELS) as ExpulsionOutcome[]).map((k) => (
            <option key={k} value={k}>
              {EXPULSION_OUTCOME_LABELS[k]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block font-bold text-slate-700 mb-1">Decision number *</label>
        <input
          type="text"
          required
          maxLength={40}
          value={decisionNumber}
          onChange={(e) => setDecisionNumber(e.target.value)}
          placeholder="e.g. BRD-EXP-2026-003"
          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
        />
      </div>
      <div className="md:col-span-3">
        <label className="block font-bold text-slate-700 mb-1">Reasons / conditions</label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
        />
      </div>
      {error && <div className="md:col-span-3 text-red-700 font-bold">{error}</div>}
      <div className="md:col-span-3 flex justify-end gap-2">
        <button type="button" onClick={onDone} className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold">
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-700 text-white hover:bg-red-800 font-bold disabled:opacity-60"
        >
          <Gavel className="w-3.5 h-3.5" />
          <span>{submitting ? 'Recording…' : 'Record Board Decision'}</span>
        </button>
      </div>
    </form>
  );
}

export default function BoardExpulsionsPage() {
  const { expulsions, feedbackNotice, feedbackIsError, setFeedbackNotice, loadError, isLoaded } = useBoardStore();
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);

  const pendingCount = expulsions.filter((e) => e.boardDecision === 'PENDING_RATIFICATION').length;

  const filters = useFilters({ search: '', severity: '', status: '', decision: '' });
  const { search, severity, status, decision } = filters.applied;
  const visible = expulsions.filter(
    (e) =>
      matchesSearch(search, e.studentName, e.studentId, e.incidentSummary) &&
      (!severity || e.severity === severity) &&
      (!status || e.caseStatus === status) &&
      (!decision || e.boardDecision === decision),
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>Statutory Disciplinary Oversight</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Disciplinary Expulsion Ratification Panel</h1>
          <p className="text-xs text-slate-500 mt-1">
            Major and Severe disciplinary cases on record, with any board determination recorded against them
          </p>
        </div>

        <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5 self-start md:self-center">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <span>{pendingCount} Without Board Decision</span>
        </span>
      </div>

      {feedbackNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            feedbackIsError ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedbackNotice}</span>
          <button onClick={() => setFeedbackNotice(null)} className="font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}

      <Card className="p-5 bg-amber-50/70 border border-amber-200 text-amber-900 rounded-xl space-y-2">
        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-amber-800">
          <Scale className="w-4 h-4 text-amber-700" />
          <span>How board determinations are recorded</span>
        </div>
        <p className="text-xs text-amber-800/90 leading-relaxed">
          A determination is stored as a governance decision of type Expulsion linked to the case. The case status itself
          (for example decision made or closed) is advanced by the Director&apos;s office.
        </p>
      </Card>

      {isLoaded && expulsions.length === 0 && !loadError && (
        <Card className="p-6 bg-white border-stitch-border text-xs text-slate-500">
          No Major or Severe disciplinary cases are on record.
        </Card>
      )}

      {expulsions.length > 0 && (
        <FilterBar
          filters={filters}
          resultCount={visible.length}
          fields={[
            { id: 'search', type: 'search', label: 'Search', placeholder: 'Student or case summary' },
            { id: 'severity', type: 'select', label: 'Severity', allLabel: 'All severities', options: optionsFrom(expulsions, (e) => e.severity) },
            { id: 'status', type: 'select', label: 'Case status', allLabel: 'All statuses', options: optionsFrom(expulsions, (e) => e.caseStatus, readable) },
            {
              id: 'decision',
              type: 'select',
              label: 'Board decision',
              allLabel: 'All',
              options: [
                { value: 'PENDING_RATIFICATION', label: 'No decision yet' },
                { value: 'DECISION_RECORDED', label: 'Decision recorded' },
              ],
            },
          ]}
        />
      )}

      <div className="space-y-4">
        {visible.map((c) => (
          <Card key={c.caseId} className="p-6 bg-white border-stitch-border space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-slate-900 text-sm">{c.studentName}</h3>
                <span className="font-mono text-xs text-slate-500">({c.studentId || '—'})</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">{c.severity}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                  Case: {readable(c.caseStatus) || '—'}
                </span>
              </div>

              <span
                className={
                  c.boardDecision === 'PENDING_RATIFICATION'
                    ? 'px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200'
                    : 'px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200'
                }
              >
                {c.boardDecision === 'PENDING_RATIFICATION' ? 'No board decision' : 'Board decision recorded'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-700">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Case summary (recorded {c.recordedAt || '—'}):</span>
              <p className="leading-relaxed font-medium">{c.incidentSummary}</p>
            </div>

            {c.boardDecision === 'DECISION_RECORDED' ? (
              <div className="pt-2 border-t border-slate-100 space-y-1 text-[11px] text-slate-500">
                <div className="flex items-center justify-between">
                  <span>
                    Decision: <strong className="text-slate-800 font-mono">{c.decisionNumber}</strong>
                  </span>
                  <span>
                    Date: <strong className="text-slate-800">{c.ratificationDate || '—'}</strong>
                  </span>
                </div>
                <p className="text-slate-700">{c.decisionSummary}</p>
              </div>
            ) : openCaseId === c.caseId ? (
              <DecisionForm caseId={c.caseId} onDone={() => setOpenCaseId(null)} />
            ) : (
              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setOpenCaseId(c.caseId)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-700 text-white hover:bg-red-800 text-xs font-bold"
                >
                  <Gavel className="w-3.5 h-3.5" />
                  <span>Record Board Determination</span>
                </button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
