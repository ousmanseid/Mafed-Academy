'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MinusCircle, XCircle } from 'lucide-react';
import type { NormalizedApplicationDocument } from '@/lib/admissions-normalize';

export type DocumentCheckStatus = 'Processing' | 'Verified' | 'VerificationFailed' | 'NeedsManualReview';

export interface DocumentCheck {
  status: DocumentCheckStatus;
  summary: string | null;
  checks: Array<{ key: string; label: string; outcome: 'passed' | 'failed' | 'review' | 'skipped'; detail: string }>;
  extracted: Array<{ label: string; value: string; expected?: string; matches?: boolean }>;
  checkedAt: string | null;
  history: Array<{ status: DocumentCheckStatus; summary: string | null; checkedAt: string }>;
}

const STATUS = {
  Processing: { label: 'Processing', style: 'bg-slate-100 text-slate-700 border-slate-200' },
  Verified: { label: 'Verified', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  VerificationFailed: { label: 'Verification failed', style: 'bg-rose-50 text-rose-800 border-rose-200' },
  NeedsManualReview: { label: 'Needs manual review', style: 'bg-amber-50 text-amber-800 border-amber-200' },
  Accepted: { label: 'Accepted by officer', style: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  Rejected: { label: 'Rejected by officer', style: 'bg-rose-50 text-rose-800 border-rose-200' },
} as const;

/** What an officer decided comes before what the automatic check found. */
export function documentState(doc: NormalizedApplicationDocument): keyof typeof STATUS {
  if (doc.verificationStatus === 'Rejected') return 'Rejected';
  if (doc.verificationStatus === 'Verified') return doc.check?.status === 'Verified' ? 'Verified' : 'Accepted';
  return doc.check?.status ?? 'NeedsManualReview';
}

export const documentStateLabel = (state: string) => STATUS[state as keyof typeof STATUS]?.label ?? state;

export function DocumentStatusBadge({ doc }: { doc: NormalizedApplicationDocument }) {
  const { label, style } = STATUS[documentState(doc)];
  return <span className={`inline-block shrink-0 whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-bold ${style}`}>{label}</span>;
}

const OUTCOME = {
  passed: <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Passed" />,
  failed: <XCircle className="h-4 w-4 text-rose-600" aria-label="Failed" />,
  review: <AlertTriangle className="h-4 w-4 text-amber-600" aria-label="Needs review" />,
  skipped: <MinusCircle className="h-4 w-4 text-slate-500" aria-label="Not performed" />,
};

/** Everything the automatic check found for one document. */
export function DocumentCheckResult({
  doc,
  canCheckAgain,
  onCheckAgain,
}: {
  doc: NormalizedApplicationDocument;
  canCheckAgain: boolean;
  onCheckAgain: () => void;
}) {
  const check = doc.check;
  const running = check?.status === 'Processing';
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-xs" aria-label="Verification result">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-slate-900">Verification result</h2>
          <DocumentStatusBadge doc={doc} />
        </div>
        {canCheckAgain && !running && (
          <button type="button" onClick={onCheckAgain} className="rounded-lg border border-slate-300 px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-50">
            {check ? 'Check again' : 'Check now'}
          </button>
        )}
      </div>

      {running ? (
        <p className="flex items-center gap-2 text-slate-600" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Reading the document…
        </p>
      ) : !check ? (
        <p className="text-slate-600">This document has not been checked yet.</p>
      ) : (
        <>
          <p className="text-slate-700">{check.summary}</p>
          {check.extracted.length > 0 && (
            <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
              <table className="register-table">
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">On the document</th>
                    <th scope="col">In the application</th>
                  </tr>
                </thead>
                <tbody>
                  {check.extracted.map((f) => (
                    <tr key={f.label} className={f.matches === false ? 'text-rose-800' : undefined}>
                      <th scope="row">{f.label}</th>
                      <td>{f.value}</td>
                      <td>
                        {f.expected ?? '–'}
                        {f.matches === false && <strong className="ml-2">Different</strong>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {check.checks.map((c) => (
              <li key={c.key} className="flex gap-2">
                <span className="shrink-0">{OUTCOME[c.outcome]}</span>
                <span>
                  <strong className="block text-slate-900">{c.label}</strong>
                  <span className="text-slate-600">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
          {(check.checkedAt || check.history.length > 0) && (
            <details className="text-slate-500">
              <summary className="cursor-pointer font-semibold">Check history</summary>
              <ul className="mt-2 space-y-1">
                {[{ status: check.status, summary: check.summary, checkedAt: check.checkedAt ?? '' }, ...check.history].map((h, i) => (
                  <li key={i}>
                    {h.checkedAt ? new Date(h.checkedAt).toLocaleString() : ''} · {STATUS[h.status]?.label}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
