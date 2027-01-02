'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { yearLabel } from '@/lib/display-text';
import { Button } from '@/components/ui/button';
import { FeeExceptionDialog } from '@/components/student-exit/fee-clearance';
import { DocumentFeesPanel } from '@/components/student-exit/document-fees-panel';
import { FormerPanel } from '@/components/student-exit/former-panel';
import type { ExitSummary } from '@/components/student-exit/graduation-panel';
import { IssuedDocuments } from '@/components/student-exit/issued-documents';
import { EXIT_API, money, Stat, Tabs, useExitRead } from '@/components/student-exit/shared';
import { TransfersPanel } from '@/components/student-exit/transfers-panel';

const TABS = [['overview', 'Overview'], ['transfers', 'Transfers'], ['former', 'Former students'], ['documents', 'Issued documents'], ['fees', 'Document fees']] as const;

/** Director: watches graduation, transfers and document fees. Decisions waiting for the Director are in Student Approvals. */
export default function DirectorStudentExitPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('overview');
  const [allowing, setAllowing] = useState(false);
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-extrabold text-slate-900">Graduation &amp; Transfers</h1>
        <Button size="sm" variant="outline" onClick={() => setAllowing(true)}>Allow with open fees</Button>
      </div>
      {allowing && <FeeExceptionDialog onClose={() => setAllowing(false)} />}
      <Tabs label="View" tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'overview' && <Overview />}
      {tab === 'transfers' && <TransfersPanel readOnly />}
      {tab === 'former' && <FormerPanel readOnly />}
      {tab === 'documents' && <Card className="border-stitch-border bg-white p-4"><IssuedDocuments readOnly /></Card>}
      {tab === 'fees' && <DocumentFeesPanel />}
    </div>
  );
}

function Overview() {
  const { data: s, error, load } = useExitRead<ExitSummary>(`${EXIT_API}/summary`);
  if (error) return <p role="alert" className="text-sm text-rose-700">{error} <button type="button" className="underline" onClick={() => void load()}>Retry</button></p>;
  if (!s) return <p role="status" className="text-sm text-slate-500">Loading…</p>;
  const open = ['REQUESTED', 'UNDER_REVIEW', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED', 'APPROVED'].reduce((n, k) => n + (s.transfers[k] ?? 0), 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Ready to graduate" value={s.graduation.eligible ?? 0} />
        <Stat label="Graduated" value={s.former.Graduated ?? 0} />
        <Stat label="Open transfer requests" value={open} />
        <Stat label="Transferred" value={s.former.Transferred_Out ?? 0} />
        <Stat label="Withdrawn" value={s.former.Withdrawn ?? 0} />
        <Stat label="Documents issued" value={Object.values(s.documents).reduce((a, b) => a + b, 0)} />
        <Stat label="Document fees collected" value={money(s.fees.collectedEtb)} />
        <Stat label="Document fees waiting" value={money(s.fees.waitingEtb)} />
      </div>
      <Card className="space-y-3 border-stitch-border bg-white p-4">
        <h2 className="text-sm font-bold text-slate-900">By academic year</h2>
        {s.byYear.length === 0 ? <p className="text-xs text-slate-600">No student has left yet.</p> : (
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-slate-200 text-slate-600">{['Academic year', 'Graduated', 'Transferred', 'Withdrawn'].map((h) => <th key={h} scope="col" className="px-2 py-2">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">{s.byYear.map((y) => <tr key={y.year}><th scope="row" className="px-2 py-2 font-semibold">{yearLabel(y.year)}</th><td className="px-2 py-2">{y.graduated}</td><td className="px-2 py-2">{y.transferred}</td><td className="px-2 py-2">{y.withdrawn}</td></tr>)}</tbody>
          </table>
          </div>
        )}
      </Card>
    </div>
  );
}
