'use client';

import Link from '@/components/ui/link';
import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { dayText } from '@/components/student-records/api';
import { readable } from '@/lib/display-text';
import { Chip, ListTable, money, Stat, Tabs, useExitList, Who } from './shared';

type State = 'Unpaid' | 'Pending' | 'Paid' | 'Failed' | 'Cancelled';
interface Row {
  invoiceId: string; invoiceNumber: string; issuedAt: string; amountEtb: number; requestNumber: string; documentLabel: string; destinationSchool: string | null; studentName: string; studentCode: string; collectedEtb: number; state: State;
  payments: Array<{ id: string; provider: string; providerReference: string | null; status: string; amountEtb: number; createdAt: string; receipt: { id: string; receiptNumber: string } | null }>;
}
interface Totals { totals: { counts: Record<string, number>; collectedEtb: number; waitingEtb: number; refundedEtb: number } }
const STATES: Record<State, [string, 'wait' | 'good' | 'bad' | 'plain']> = { Unpaid: ['Not paid', 'wait'], Pending: ['Payment pending', 'wait'], Paid: ['Verified', 'good'], Failed: ['Payment failed', 'bad'], Cancelled: ['Cancelled', 'plain'] };
const TABS = [['', 'All'], ...Object.entries(STATES).map(([k, [l]]) => [k, l] as const)] as ReadonlyArray<readonly [State | '', string]>;

/** Fees of official and transfer transcripts, apart from tuition and registration. Finance opens an invoice to record a bank payment. */
export function DocumentFeesPanel({ canRecord }: { canRecord?: boolean }) {
  const [state, setState] = useState<State | ''>('');
  const list = useExitList<Row, Totals>('fees', { state });
  const t = list.data?.totals;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3"><Stat label="Collected document fees" value={t ? money(t.collectedEtb) : '…'} /><Stat label="Waiting for payment" value={t ? money(t.waitingEtb) : '…'} /><Stat label="Refunded" value={t ? money(t.refundedEtb) : '…'} /></div>
      <Card className="space-y-4 border-stitch-border bg-white p-4">
        <Tabs label="Payment state" tabs={TABS} value={state} onChange={setState} counts={t ? { ...t.counts, '': Object.values(t.counts).reduce((a, b) => a + b, 0) } : undefined} />
        <ListTable list={list} searchLabel="Search by name, student ID or invoice number" empty="No document fees." head={['Student', 'Invoice', 'Amount', 'Payments and receipts', 'Status']}>
          {(r) => (
            <tr key={r.invoiceId} className="align-top" data-testid="fee-row">
              <td className="px-2 py-2"><Who name={r.studentName} code={r.studentCode} /></td>
              <td className="px-2 py-2">{canRecord ? <Link href={`/finance/invoices?invoice=${r.invoiceId}`} className="font-mono font-semibold text-[#0B1843] underline">{r.invoiceNumber}</Link> : <span className="font-mono">{r.invoiceNumber}</span>}<span className="block text-slate-500">{r.documentLabel} {r.requestNumber}, {dayText(r.issuedAt)}</span></td>
              <td className="px-2 py-2">{money(r.amountEtb)}</td>
              <td className="px-2 py-2">
                {r.payments.length === 0 ? '–' : r.payments.map((p) => (
                  <span key={p.id} className="block">{money(p.amountEtb)}, {readable(p.provider)}, {dayText(p.createdAt)}: {p.receipt ? <Link href={`/payments/receipts/${p.receipt.id}`} className="font-semibold text-[#0B1843] underline">{p.receipt.receiptNumber}</Link> : readable(p.status)}</span>
                ))}
              </td>
              <td className="px-2 py-2"><Chip tone={STATES[r.state][1]}>{STATES[r.state][0]}</Chip></td>
            </tr>
          )}
        </ListTable>
      </Card>
    </div>
  );
}
