'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Vote, Download, Plus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useBoardStore, type GovernanceDecisionType } from '@/lib/use-board-store';

const DECISION_TYPE_LABELS: Record<string, string> = {
  General: 'General resolution',
  PolicyApproval: 'Policy approval',
  AccountRestriction: 'Account restriction',
  Expulsion: 'Expulsion determination',
};

export default function BoardGovernancePage() {
  const {
    resolutions,
    recordDecision,
    exportBoardPack,
    feedbackNotice,
    feedbackIsError,
    setFeedbackNotice,
    loadError,
    isLoaded,
  } = useBoardStore();

  const [showForm, setShowForm] = useState(false);
  const [decisionNumber, setDecisionNumber] = useState('');
  const [decisionType, setDecisionType] = useState<GovernanceDecisionType>('General');
  const [summary, setSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!decisionNumber.trim()) {
      setFormError('A decision number is required.');
      return;
    }
    if (summary.trim().length < 10) {
      setFormError('The decision summary must be at least 10 characters.');
      return;
    }
    setSubmitting(true);
    const result = await recordDecision({ decisionNumber, decisionType, summary });
    setSubmitting(false);
    if (!result.ok) {
      setFormError(result.error || 'Decision could not be recorded.');
      return;
    }
    setFeedbackNotice(`Decision ${decisionNumber.trim()} recorded.`);
    setShowForm(false);
    setDecisionNumber('');
    setSummary('');
    setDecisionType('General');
  };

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
            <span>Governance & Trustees</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Board Resolutions & Decisions Register</h1>
          <p className="text-xs text-slate-500 mt-1">
            Governance decisions recorded on the institutional register, with their decision numbers and dates
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-center">
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-stitch-border bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Record Decision</span>
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={async () => {
              if (submitting) return;
              setSubmitting(true);
              try {
                await exportBoardPack();
              } finally {
                setSubmitting(false);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-stitch-gold" />
            <span>{submitting ? 'Generating...' : 'Generate Board Pack'}</span>
          </button>
        </div>
      </div>

      {feedbackNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${feedbackIsError ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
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

      {showForm && (
        <Card className="p-6 bg-white border-stitch-border">
          <h3 className="text-sm font-bold text-slate-900 mb-1">Record a governance decision</h3>
          <p className="text-[11px] text-slate-500 mb-4">
            Record a decision the board has already adopted. The register stores the decision number, type, summary and
            date; vote tallies are not captured by the system.
          </p>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Decision number *</label>
              <input
                type="text"
                required
                maxLength={40}
                value={decisionNumber}
                onChange={(e) => setDecisionNumber(e.target.value)}
                placeholder="e.g. BRD-2026-014"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Decision type</label>
              <select
                value={decisionType}
                onChange={(e) => setDecisionType(e.target.value as GovernanceDecisionType)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
              >
                <option value="General">General resolution</option>
                <option value="PolicyApproval">Policy approval</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block font-bold text-slate-700 mb-1">Decision summary * (min. 10 characters)</label>
              <textarea
                rows={3}
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
              />
            </div>
            {formError && <div className="md:col-span-3 text-red-700 font-bold">{formError}</div>}
            <div className="md:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold disabled:opacity-60"
              >
                {submitting ? 'Recording…' : 'Record Decision'}
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Decisions register */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Vote className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">Recorded Decisions ({resolutions.length})</h3>
          </div>
        </div>

        {isLoaded && resolutions.length === 0 && !loadError && (
          <p className="mt-4 text-xs text-slate-500">No governance decisions have been recorded yet.</p>
        )}

        <div className="mt-4 divide-y divide-slate-100">
          {resolutions.map((r) => (
            <div key={r.id} className="py-4 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                  {r.decisionNumber || '—'}
                </span>
                <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                  {DECISION_TYPE_LABELS[r.decisionType] || r.decisionType || '—'}
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{r.summary}</p>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span>
                  Decided: <strong className="text-slate-700">{r.decidedAt || '—'}</strong>
                </span>
                <span>•</span>
                <span>
                  Scope: <strong className="text-slate-700">{r.targetEntityType || '—'}</strong>
                </span>
                {r.meetingCode && (
                  <>
                    <span>•</span>
                    <span>
                      Meeting: <strong className="text-slate-700">{r.meetingCode}</strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
