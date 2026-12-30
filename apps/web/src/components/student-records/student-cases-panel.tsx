'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/card';
import { EXIT_API, useExitRead } from '@/components/student-exit/shared';
import { Button } from '@/components/ui/button';
import { Pager } from '@/components/ui/pager';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';
import { yearLabel } from '@/lib/display-text';
import { dayText, errorText, recordsApi } from './api';

interface StudentCase {
  id: string;
  kind: 'Transfer' | 'Withdrawal' | 'Graduation';
  status: 'PendingApproval' | 'Approved' | 'Rejected' | 'Cancelled';
  studentCode: string;
  studentName: string;
  gradeName: string | null;
  academicYear: string | null;
  annualAverage: number | null;
  reason: string;
  destinationSchool: string | null;
  effectiveDate: string;
  clearance: { outstandingEtb?: number } | null;
  verifiedByName: string | null;
  verifiedAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}
const STATUS = {
  PendingApproval: ['Waiting for approval', 'bg-amber-50 text-amber-900 border-amber-200'],
  Approved: ['Approved', 'bg-emerald-50 text-emerald-800 border-emerald-200'],
  Rejected: ['Rejected', 'bg-rose-50 text-rose-800 border-rose-200'],
  Cancelled: ['Cancelled', 'bg-slate-100 text-slate-700 border-slate-200'],
} as const;

/** Transfers, withdrawals and graduations. The Director decides, or the Registrar where school policy allows it; the Registrar can take a waiting one back. */
export function StudentCasesPanel({ role }: { role: 'director' | 'registrar' }) {
  const [status, setStatus] = useState('PendingApproval');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: StudentCase[]; total: number; pageSize: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const next = await recordsApi<NonNullable<typeof data>>(`/api/v1/student-cases?${new URLSearchParams({ status, kind, page: String(page) })}`);
      if (mine !== seq.current) return;
      setData(next);
      setError(null);
    } catch (err) {
      if (mine === seq.current) setError(errorText(err));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [status, kind, page]);
  useEffect(() => void load(), [load]);
  useRealtimeSync(['registrar', 'students'], () => void load());

  const act = async (c: StudentCase, outcome: 'Approved' | 'Rejected' | 'Cancelled') => {
    let note = '';
    if (outcome === 'Rejected') {
      const typed = await promptDialog({ title: `Reject the ${c.kind.toLowerCase()} of ${c.studentName}?`, message: 'The student stays active.', label: 'Reason', required: true, minLength: 5, confirmLabel: 'Reject', tone: 'danger' });
      if (typed === null) return;
      note = typed.trim();
    } else {
      const message = outcome === 'Cancelled'
        ? 'It is taken back and the student stays active.'
        : c.kind === 'Graduation'
          ? 'The student becomes a graduate and leaves the active class lists. The certificate and final transcript can then be issued.'
          : 'The student leaves the active class lists. All results and records are kept.';
      if (!(await confirmDialog({ title: `${outcome === 'Cancelled' ? 'Cancel' : 'Approve'} the ${c.kind.toLowerCase()} of ${c.studentName}?`, message, confirmLabel: outcome === 'Cancelled' ? 'Take back' : 'Approve' }))) return;
    }
    setBusy(c.id);
    try {
      await recordsApi(`/api/v1/student-cases/${c.id}/${outcome === 'Cancelled' ? 'cancel' : 'decision'}`, { outcome, note });
      toast.success(`${c.kind} of ${c.studentName}: ${outcome.toLowerCase()}.`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
      void load();
    }
  };

  const rule = useExitRead<{ directorApproval: string }>(role === 'registrar' ? `${EXIT_API}/settings` : null);
  const registrarDecides = rule.data?.directorApproval === 'Optional';

  const select = 'h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs';
  return (
    <Card className="space-y-3 border-stitch-border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">Transfers, withdrawals and graduations {data ? `(${data.total})` : ''}</h2>
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          <select aria-label="Status" className={select} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            {Object.entries(STATUS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
            <option value="">All</option>
          </select>
          <select aria-label="Type" className={select} value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}>
            <option value="">All types</option>
            <option value="Transfer">Transfers</option>
            <option value="Withdrawal">Withdrawals</option>
            <option value="Graduation">Graduations</option>
          </select>
        </div>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700">{error} <button type="button" className="underline" onClick={() => void load()}>Retry</button></p>}
      {data?.items.length === 0 && !error && <p className="py-6 text-center text-xs text-slate-500">{status === 'PendingApproval' ? 'Nothing is waiting.' : 'No cases match.'}</p>}
      {!data && loading && <p role="status" className="py-6 text-center text-xs text-slate-500">Loading…</p>}
      <ul className="divide-y divide-slate-100" aria-busy={loading}>
        {data?.items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs text-slate-700" data-testid="student-case">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-slate-900">{c.studentName} <span className="font-mono text-xs font-normal text-slate-500">{c.studentCode}</span></p>
              <p>
                <strong>{c.kind}</strong>{c.destinationSchool ? ` to ${c.destinationSchool}` : ''} · {[c.gradeName, yearLabel(c.academicYear ?? '')].filter(Boolean).join(', ') || 'No open enrollment'}
                {c.kind === 'Graduation' ? (c.annualAverage !== null ? ` · average ${c.annualAverage}` : '') : ` · leaves ${dayText(c.effectiveDate)}`}
              </p>
              <p className="whitespace-pre-wrap">Reason: {c.reason}</p>
              {Boolean(c.clearance?.outstandingEtb) && <p className="text-amber-900">Open fees when verified: ETB {c.clearance!.outstandingEtb!.toLocaleString()}</p>}
              <p className="text-slate-500">
                Verified by {c.verifiedByName ?? 'the Registrar'}, {dayText(c.verifiedAt)}
                {c.decidedAt ? ` · ${STATUS[c.status][0]} by ${c.decidedByName ?? '—'}, ${dayText(c.decidedAt)}` : ''}
              </p>
              {c.decisionNote && <p>Note: {c.decisionNote}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {c.status !== 'PendingApproval' || role === 'registrar' ? <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}</span> : null}
              {c.status === 'PendingApproval' && role === 'director' && (
                <>
                  <Button size="sm" disabled={busy !== null} onClick={() => void act(c, 'Approved')}>{busy === c.id ? 'Saving…' : 'Approve'}</Button>
                  <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act(c, 'Rejected')}>Reject</Button>
                </>
              )}
              {c.status === 'PendingApproval' && role === 'registrar' && registrarDecides && <Button size="sm" disabled={busy !== null} onClick={() => void act(c, 'Approved')}>{busy === c.id ? 'Saving…' : 'Approve'}</Button>}
              {c.status === 'PendingApproval' && role === 'registrar' && (
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act(c, 'Cancelled')}>{busy === c.id ? 'Saving…' : 'Take back'}</Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {data && <Pager offset={(page - 1) * data.pageSize} pageSize={data.pageSize} shown={data.items.length} total={data.total} loading={loading} onChange={(o) => setPage(o / data.pageSize + 1)} />}
    </Card>
  );
}
