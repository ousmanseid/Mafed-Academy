'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { isCachedAnswerFresh } from '@/lib/client-cache';
import { useFirstAnswer } from '@/lib/first-answers';
import Link from '@/components/ui/link';
import { Check, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { recordsApi } from '@/components/student-records/api';
import type { NormalizedApplicationRecord } from '@/lib/admissions-normalize';
import type { HrMetrics } from '@/lib/hr-data';
import { LoadingLines, Panel, PanelLink } from './parts';

/* ---------------------------------------------------------------- Registrar */

interface ResultPackages {
  examinations: Array<{ sections: Array<{ readyToPublish: boolean; published: unknown }> }>;
}

/** Sections whose marks are all approved and whose results families cannot see yet. */
export function resultsToPublish(data: ResultPackages): number {
  return data.examinations.reduce((n, e) => n + e.sections.filter((s) => s.readyToPublish && !s.published).length, 0);
}

const PACKAGES_URL = '/api/v1/registrar/results/packages';
const REQUESTS_URL = '/api/v1/student-services/documents?page=1&pageSize=1';
const openRequests = (d: { counts: Record<string, number> }) => (d.counts.Submitted ?? 0) + (d.counts.Processing ?? 0);

export interface RegistrarStep {
  key: string;
  title: string;
  /** null while it is not known. */
  count: number | null;
  waiting: string;
  clear: string;
  href: string;
}

/** The Registrar's work in the order a student meets it. `ready` and `withoutSection` come with the desk itself. */
export function RegistrarSteps({ ready, withoutSection, onOpenReady }: { ready: number | null; withoutSection: number | null; onOpenReady: () => void }) {
  const firstResults = useFirstAnswer<any>(PACKAGES_URL);
  const firstRequests = useFirstAnswer<any>(REQUESTS_URL);
  const [results, setResults] = useState<number | null>(() => (firstResults ? resultsToPublish(firstResults.data ?? firstResults) : null));
  const [requests, setRequests] = useState<number | null>(() => (firstRequests ? openRequests(firstRequests.data ?? firstRequests) : null));
  const load = useCallback(async () => {
    await Promise.all([
      recordsApi<ResultPackages>(PACKAGES_URL).then((d) => setResults(resultsToPublish(d))).catch(() => setResults(null)),
      recordsApi<{ counts: Record<string, number> }>(REQUESTS_URL)
        .then((d) => setRequests(openRequests(d)))
        .catch(() => setRequests(null)),
    ]);
  }, []);
  useEffect(() => {
    // Both numbers came with the page a moment ago: they are not asked for twice.
    if (!(isCachedAnswerFresh(PACKAGES_URL) && isCachedAnswerFresh(REQUESTS_URL))) void load();
  }, [load]);
  useRealtimeSync(['registrar', 'results'], () => void load());

  const steps: RegistrarStep[] = [
    { key: 'register', title: 'Register', count: ready, waiting: 'paid and ready to register', clear: 'Nobody is waiting', href: '' },
    { key: 'place', title: 'Give a section', count: withoutSection, waiting: 'registered without a section', clear: 'Everyone has a section', href: '/registrar/sections' },
    { key: 'publish', title: 'Publish results', count: results, waiting: results === 1 ? 'section ready to publish' : 'sections ready to publish', clear: 'No results are ready', href: '/registrar/results' },
    { key: 'papers', title: 'Issue documents', count: requests, waiting: requests === 1 ? 'request to handle' : 'requests to handle', clear: 'No open request', href: '/registrar/requests' },
  ];
  return (
    <ol aria-label="Work in order" className="grid overflow-hidden rounded-xl border border-stitch-border bg-white sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((s, i) => {
        const open = s.count !== null && s.count > 0;
        const body = (
          <>
            <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-xs', open ? 'bg-cyan-800 text-white' : 'bg-slate-200 text-slate-700')}>{s.count === 0 ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}</span>
              {s.title}
              <ChevronRight className="ml-auto h-4 w-4 text-slate-500" aria-hidden="true" />
            </span>
            <span className="mt-3 block text-3xl font-extrabold tabular-nums text-slate-900">{s.count === null ? '…' : s.count.toLocaleString()}</span>
            <span className="block text-sm text-slate-600">{s.count === 0 ? s.clear : s.waiting}</span>
          </>
        );
        const className = cn('block h-full w-full p-5 text-left hover:bg-cyan-50/60', open && 'bg-cyan-50');
        return (
          <li key={s.key} className="border-b border-stitch-border last:border-b-0 sm:odd:border-r lg:border-b-0 lg:border-r lg:last:border-r-0">
            {s.href ? <Link href={s.href} className={className}>{body}</Link> : <button type="button" onClick={onOpenReady} className={className}>{body}</button>}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------------------------------------------------------- Admission */

const STAGES: Array<{ key: string; title: string; statuses: string[]; empty: string }> = [
  { key: 'review', title: 'To review', statuses: ['Submitted', 'UnderReview'], empty: 'Nothing to review' },
  { key: 'correct', title: 'With the family', statuses: ['NeedsCorrection'], empty: 'No correction open' },
  { key: 'waitlist', title: 'Waiting list', statuses: ['WaitingList'], empty: 'Nobody on the list' },
  { key: 'finance', title: 'With Finance', statuses: ['ApprovedByAdmissions', 'FinancePending', 'FinanceRejected'], empty: 'Nobody at Finance' },
  { key: 'done', title: 'Paid or registered', statuses: ['PaymentVerified', 'RegistrationProcessing', 'Enrolled'], empty: 'Nobody yet' },
];

/** Applications by stage; in every stage the one that has waited longest comes first. */
export function applicationStages<T extends Pick<NormalizedApplicationRecord, 'status' | 'submittedAt'>>(rows: T[]) {
  const at = (r: T) => new Date(r.submittedAt).getTime() || 0;
  return STAGES.map((s) => ({ ...s, rows: rows.filter((r) => s.statuses.includes(r.status)).sort((a, b) => (s.key === 'done' ? at(b) - at(a) : at(a) - at(b))) }));
}

export function AdmissionBoard({ applications, loading, capped, onOpen }: { applications: NormalizedApplicationRecord[]; loading: boolean; capped: boolean; onOpen: (app: NormalizedApplicationRecord) => void }) {
  const waiting = loading && applications.length === 0;
  return (
    <section aria-label="Applications by stage">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {applicationStages(applications).map((s) => (
          <div key={s.key} className={cn('min-w-0 rounded-xl p-3', s.key === 'review' ? 'bg-[#e8f1fc]' : 'bg-slate-100')}>
            <h2 className="flex items-baseline justify-between px-1 text-sm font-bold text-slate-900">
              {s.title} <span className="text-xl font-extrabold tabular-nums">{waiting ? '…' : s.rows.length}</span>
            </h2>
            <ul className="mt-2 space-y-2">
              {s.rows.slice(0, 3).map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => onOpen(a)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left hover:border-[#0B1843]">
                    <span className="block break-words text-sm font-semibold text-slate-900">{a.studentFullName}</span>
                    <span className="block text-xs text-slate-600">{a.targetGrade} · {new Date(a.submittedAt).toLocaleDateString()}</span>
                  </button>
                </li>
              ))}
            </ul>
            {!waiting && s.rows.length === 0 && <p className="px-1 pt-1 text-xs text-slate-600">{s.empty}</p>}
            {s.rows.length > 3 && <p className="px-1 pt-2 text-xs text-slate-600">and {s.rows.length - 3} more in the list below</p>}
          </div>
        ))}
      </div>
      {capped && <p className="mt-2 text-xs text-slate-500">Counted from the newest {applications.length} applications.</p>}
    </section>
  );
}

/* ----------------------------------------------------------------------- HR */

const HIRING: Array<{ label: string; statuses: string[] }> = [
  { label: 'Applied', statuses: ['Submitted', 'UnderReview', 'Shortlisted', 'OnHold'] },
  { label: 'Interview', statuses: ['InterviewScheduled', 'InterviewCompleted'] },
  { label: 'Chosen by HR', statuses: ['Selected', 'RecommendedForHiring'] },
  { label: 'With the Director', statuses: ['AwaitingDirectorApproval'] },
  { label: 'Approved, contract', statuses: ['Approved', 'OfferIssued', 'OfferAccepted'] },
  { label: 'Hired', statuses: ['Hired'] },
];
const ENDED = ['Rejected', 'Closed', 'OfferDeclined'];

/** Candidates per hiring step. A status without a step of its own is still counted, under "Other". */
export function hiringSteps(byStage: Record<string, number>): Array<{ label: string; count: number }> {
  const known = new Set([...HIRING.flatMap((h) => h.statuses), ...ENDED]);
  const sum = (keys: string[]) => keys.reduce((n, k) => n + (byStage[k] ?? 0), 0);
  const other = sum(Object.keys(byStage).filter((k) => !known.has(k)));
  return [
    ...HIRING.map((h) => ({ label: h.label, count: sum(h.statuses) })),
    ...(other > 0 ? [{ label: 'Other', count: other }] : []),
    { label: 'Not hired', count: sum(ENDED) },
  ];
}

export function HiringPath({ metrics, loading }: { metrics: HrMetrics; loading: boolean }) {
  const steps = metrics.applicationsByStage ? hiringSteps(metrics.applicationsByStage) : null;
  return (
    <Panel title="Hiring" action={<PanelLink href="/hr/candidates">Manage recruitment &amp; emails</PanelLink>}>
      {!steps ? (
        loading ? <LoadingLines rows={4} /> : <p className="text-sm text-slate-500">The candidates could not be counted.</p>
      ) : (
        <ol>
          {steps.map((s, i) => (
            <li key={s.label} className="relative flex items-center gap-3 pb-4 last:pb-0">
              {i < steps.length - 1 && <span className="absolute left-4 top-8 h-full w-px bg-slate-200" aria-hidden="true" />}
              <span className={cn('relative flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-sm font-bold tabular-nums', s.count > 0 && s.label !== 'Not hired' ? 'bg-emerald-800 text-white' : 'bg-slate-100 text-slate-600')}>{s.count}</span>
              <span className={cn('text-sm', s.count > 0 ? 'font-semibold text-slate-900' : 'text-slate-500')}>{s.label}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">
        <Link href="/hr/vacancies" className="font-semibold text-[#0B1843] hover:underline">{loading && !steps ? '…' : metrics.activeVacanciesCount} open vacancies</Link> · {metrics.interviewsScheduledCount ?? 0} interviews planned
      </p>
    </Panel>
  );
}

/** The people of the school on one line. */
export function StaffLine({ metrics, loaded }: { metrics: HrMetrics; loaded: boolean }) {
  const show = (n: number | undefined) => (loaded ? (n ?? 0).toLocaleString() : '…');
  const other = Math.max(0, metrics.totalStaffCount - metrics.fullTimeCount - metrics.contractCount);
  const parts = [
    { label: 'Permanent', n: metrics.fullTimeCount, color: '#047857' },
    { label: 'Fixed-term', n: metrics.contractCount, color: '#257de0' },
    { label: 'Other or no contract', n: other, color: '#d97706' },
  ];
  return (
    <section aria-label="Staff" className="rounded-xl border border-stitch-border bg-white p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <p className="text-sm text-slate-600"><strong className="mr-2 text-3xl font-extrabold text-slate-900">{show(metrics.totalStaffCount)}</strong>people work at the school</p>
        <p className="text-sm text-slate-600">
          Stayed with us: <strong className="text-slate-900">{loaded && metrics.totalStaffCount > 0 ? `${metrics.facultyRetentionPct}%` : loaded ? '—' : '…'}</strong> · Hired through Mafed: <strong className="text-slate-900">{show(metrics.hiredTeachersCount)}</strong> · Teachers added by HR: <strong className="text-slate-900">{show(metrics.existingTeachersRegisteredCount)}</strong>
        </p>
      </div>
      <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded bg-slate-100" aria-hidden="true">
        {loaded && parts.filter((p) => p.n > 0).map((p) => <span key={p.label} style={{ flexGrow: p.n, background: p.color }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden="true" />{p.label} <strong className="tabular-nums text-slate-900">{show(p.n)}</strong></li>
        ))}
      </ul>
    </section>
  );
}
