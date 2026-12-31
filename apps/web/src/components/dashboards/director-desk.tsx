'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { recordsApi } from '@/components/student-records/api';
import { billingGet, ETB, type BillingSummary, type FinanceReport } from '@/components/finance/billing-client';
import type { RefundPage } from '@/components/finance/refunds-board';
import type { DirectorOverviewData } from '@/lib/use-director-store';
import { useBilling } from './finance-money';
import { EmptyNote, LoadingLines, MonthColumns, Panel, PanelLink, ValueBars, WorkList, type WorkItem } from './parts';

type Counts = { marks: number | null; signatures: number | null; documents: number | null; cases: number | null; fees: number | null; refunds: number | null };
const UNKNOWN: Counts = { marks: null, signatures: null, documents: null, cases: null, fees: null, refunds: null };

interface SignaturesWaiting {
  results: Array<{ state: 'Waiting' | 'Changed' | 'Signed' }>;
  idCards: { total: number };
  documents: { total: number };
}

/** The approvals that live on their own pages. Each one is read by itself, so one failure hides only its own number. */
function useApprovalCounts(): { counts: Counts; settled: boolean } {
  const [counts, setCounts] = useState<Counts>(UNKNOWN);
  const [settled, setSettled] = useState(false);
  const load = useCallback(async () => {
    const read = async (key: keyof Counts, job: Promise<number>) => {
      try {
        const n = await job;
        setCounts((c) => ({ ...c, [key]: n }));
      } catch {
        setCounts((c) => ({ ...c, [key]: null }));
      }
    };
    await Promise.all([
      read('signatures', recordsApi<SignaturesWaiting>('/api/v1/signatures/waiting').then((w) => w.results.filter((r) => r.state !== 'Signed').length + w.idCards.total + w.documents.total)),
      read('marks', recordsApi<{ total: number }>('/api/v1/director/marks/count').then((r) => r.total)),
      read('documents', recordsApi<{ total: number }>('/api/v1/student-services/documents?status=Verified&category=academic&page=1&pageSize=1').then((r) => r.total)),
      read('cases', recordsApi<{ total: number }>('/api/v1/student-cases?status=PendingApproval&kind=&page=1').then((r) => r.total)),
      read('fees', billingGet<BillingSummary>('summary').then((s) => s.tariffs.Proposed ?? 0)),
      read('refunds', billingGet<RefundPage>('refunds', { status: 'Pending', limit: 1 }).then((r) => r.counts.Pending ?? 0)),
    ]);
    setSettled(true);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['finance', 'registrar', 'results', 'academics', 'director'], () => void load());
  return { counts, settled };
}

export function directorWork(dockets: DirectorOverviewData['dockets'] | null, counts: Counts): WorkItem[] {
  return [
    { key: 'hiring', label: 'New staff to approve', detail: 'Recommended by HR', count: dockets?.pendingHiringCount ?? null, href: '/director/appeals' },
    { key: 'headMarks', label: 'Marks to approve', detail: 'Entered by a Department Head or Head of Grade', count: counts.marks, href: '/director/marks' },
    { key: 'marks', label: 'Mark corrections', count: dockets?.pendingCorrectionsCount ?? null, href: '/director/appeals' },
    { key: 'appeals', label: 'Appeals against a restriction', count: dockets?.pendingAppealsCount ?? null, href: '/director/appeals' },
    { key: 'cases', label: 'Students leaving or graduating', count: counts.cases, href: '/director/approvals' },
    { key: 'documents', label: 'Transcripts and certificates to approve', count: counts.documents, href: '/director/approvals' },
    { key: 'signatures', label: 'Papers to sign', detail: 'Results, ID cards and documents', count: counts.signatures, href: '/director/signatures' },
    { key: 'fees', label: 'Fee tariffs to approve', count: counts.fees, href: '/director/fees' },
    { key: 'refunds', label: 'Refunds to approve', count: counts.refunds, href: '/director/refunds' },
  ];
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-300">{label}</dt>
      <dd className="mt-1 text-2xl font-extrabold text-white">{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-slate-300">{note}</dd>}
    </div>
  );
}

/** The whole school in one band: the numbers a Director is asked for first. */
export function SchoolBand({ overview, loading }: { overview: DirectorOverviewData | null; loading: boolean }) {
  const m = overview?.institutionalMetrics;
  const show = (n: number | null | undefined) => (overview && n !== null && n !== undefined ? Number(n).toLocaleString() : loading ? '…' : '—');
  const gender = m?.students?.genderDistribution;
  return (
    <section aria-label="The school now" className="rounded-xl bg-[#0B1843] p-5 sm:p-6">
      <p className="mb-4 text-sm font-semibold text-[#e3c19d]">{m?.academicYear?.name || 'The school now'}</p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
        <Figure label="Enrolled students" value={show(m?.students?.totalEnrolled)} note={gender ? `${gender.female} girls · ${gender.male} boys` : undefined} />
        <Figure label="Attendance" value={m?.attendance?.totalRecordsEvaluated ? `${m.attendance.averageAttendanceRatePercent}%` : overview || !loading ? '—' : '…'} note={overview && !m?.attendance?.totalRecordsEvaluated ? 'None recorded yet' : undefined} />
        <Figure label="Teachers" value={show(m?.staffing?.teachersCount)} />
        <Figure label="Leaders appointed" value={show(overview?.dockets?.activeAppointmentsCount)} />
        <Figure label="Fees collected" value={overview ? `${m?.finance?.collectionRatePercent ?? 0}%` : loading ? '…' : '—'} note={overview ? ETB(Number(m?.finance?.totalCollectedEtb ?? 0)) : undefined} />
      </dl>
    </section>
  );
}

export function DirectorDecisions({ overview, loading }: { overview: DirectorOverviewData | null; loading: boolean }) {
  const { counts, settled } = useApprovalCounts();
  const items = directorWork(overview?.dockets ?? null, counts);
  const total = items.reduce((n, i) => n + (i.count ?? 0), 0);
  const unread = items.filter((i) => i.count === null).length;
  const hiring = overview?.pendingHiringPreview ?? [];
  const corrections = overview?.pendingCorrectionsPreview ?? [];

  return (
    <Panel title="Waiting for your decision" action={<PanelLink href="/director/appeals">Appeals</PanelLink>}>
      {unread === 0 && (
        <p className="-mt-2 mb-3 text-sm text-slate-600">{total === 0 ? 'Nothing is waiting for you.' : `${total.toLocaleString()} waiting in total.`}</p>
      )}
      <WorkList items={items} />
      {settled && !loading && unread > 0 && <p className="mt-3 text-xs text-rose-700">Some numbers could not be read. Open the page to see them.</p>}

      {(hiring.length > 0 || corrections.length > 0) && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <h3 className="mb-1 text-sm font-bold text-slate-900">Newest</h3>
          <ul className="divide-y divide-slate-100">
            {hiring.map((item) => (
              <DecisionRow key={item.id} kind="New staff" name={item.candidateName} text={[item.vacancyTitle, item.departmentName].filter(Boolean).join(' · ')} />
            ))}
            {corrections.map((item) => (
              <DecisionRow key={item.id} kind="Mark correction" name={`${item.studentName} (${item.studentCode})`} text={`New score ${item.proposedScore} · ${item.reason}`} />
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function DecisionRow({ kind, name, text }: { kind: string; name: string; text: string }) {
  return (
    <li className="flex items-center justify-between gap-4 py-2.5 text-sm">
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900">{name}</span>
        <span className="block text-xs text-slate-500">{kind}{text ? ` · ${text}` : ''}</span>
      </span>
      <Link href="/director/appeals" aria-label={`Review ${name}`} className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50">Review</Link>
    </li>
  );
}

export function EnrollmentByGrade({ overview, loading }: { overview: DirectorOverviewData | null; loading: boolean }) {
  const grades: Array<{ gradeName: string; count: number }> = overview?.institutionalMetrics?.students?.gradeDistribution ?? [];
  return (
    <Panel title="Students in each grade" action={<PanelLink href="/director/analytics">School statistics</PanelLink>}>
      {!overview ? (
        loading ? <LoadingLines rows={4} /> : <EmptyNote>The numbers could not be loaded.</EmptyNote>
      ) : grades.length === 0 ? (
        <EmptyNote>No student is enrolled this academic year yet.</EmptyNote>
      ) : (
        <ValueBars rows={grades.map((g) => ({ label: g.gradeName, value: g.count }))} />
      )}
    </Panel>
  );
}

export function IncomeByMonth() {
  const { data, error } = useBilling<FinanceReport>('report');
  return (
    <Panel title="Fees collected each month (ETB)">
      {data ? (
        <>
          <MonthColumns rows={data.collectionsByMonth} />
          <p className="mt-3 text-sm text-slate-700">Still unpaid: <strong className="text-slate-900">{ETB(data.totals.outstandingEtb)}</strong></p>
        </>
      ) : error ? <EmptyNote>The monthly figures could not be loaded: {error}</EmptyNote> : <LoadingLines rows={4} />}
    </Panel>
  );
}
