'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { billingGet, billingPost, ETB, type IntegrityReport } from './billing-client';

const RESOLUTION: Record<string, string> = {
  CancelAndReissue: 'Cancel and reissue with one fee',
  Cancel: 'Cancel (not owed)',
  RefundOrAdjust: 'Finance adjustment or refund',
};

/**
 * Finance's check of the fee records: duplicated fee lines and registration fees on enrolled students. Resolving
 * verifies open Chapa payments first, never cancels an invoice with money on it, and records every step.
 */
export function FeeIntegrityCard({ onResolved }: { onResolved?: () => void | Promise<void> }) {
  const [report, setReport] = useState<IntegrityReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Array<{ invoiceNumber: string; outcome: string; detail: string }> | null>(null);

  const load = useCallback(async () => {
    try {
      setReport(await billingGet<IntegrityReport>('integrity'));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'The fee records could not be checked.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!report && !error) return null;
  const issues = report?.invoices ?? [];
  const tariffs = report?.tariffs ?? [];
  if (!error && issues.length === 0 && tariffs.length === 0 && !results) return null;

  const resolvable = issues.filter((i) => i.resolution !== 'RefundOrAdjust');
  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const resolve = async () => {
    if (busy || picked.size === 0 || reason.trim().length < 10) return;
    setBusy(true);
    try {
      const out = await billingPost<{ results: Array<{ invoiceNumber: string; outcome: string; detail: string }> }>('integrity/resolve', {
        invoiceIds: [...picked],
        reason: reason.trim(),
      });
      setResults(out.results);
      setPicked(new Set());
      await load();
      await onResolved?.();
    } catch (e: any) {
      setError(e?.message || 'The invoices could not be resolved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 border-amber-200 bg-amber-50/40" data-testid="fee-integrity-card">
      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600" /> Fee record check
      </h2>
      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}

      {tariffs.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-slate-700">
          {tariffs.map((t) => (
            <li key={t.feeVersionId}>
              <strong>{t.name} (v{t.versionNo})</strong> repeats {t.duplicates.map((d) => `${d.label} (${ETB(d.amountEtb)})`).join(', ')}. The
              repeated line is not billed; revise the tariff to remove it.
            </li>
          ))}
        </ul>
      )}

      {issues.length > 0 && (
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-500 border-b border-amber-200">
                <th className="py-1.5 pr-2"><span className="sr-only">Actions</span></th>
                <th className="py-1.5 pr-3">Invoice</th>
                <th className="py-1.5 pr-3">Payer</th>
                <th className="py-1.5 pr-3">Problem</th>
                <th className="py-1.5 pr-3 text-right">Billed</th>
                <th className="py-1.5 pr-3 text-right">Correct</th>
                <th className="py-1.5 pr-3 text-right">Paid</th>
                <th className="py-1.5">Resolution</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((i) => (
                <tr key={i.invoiceId} className="border-b border-amber-100 align-top">
                  <td className="py-1.5 pr-2">
                    {i.resolution !== 'RefundOrAdjust' && (
                      <input type="checkbox" aria-label={`Select ${i.invoiceNumber}`} checked={picked.has(i.invoiceId)} onChange={() => toggle(i.invoiceId)} />
                    )}
                  </td>
                  <td className="py-1.5 pr-3 whitespace-nowrap font-mono text-[11px]">{i.invoiceNumber}</td>
                  <td className="py-1.5 pr-3">{i.payer}</td>
                  <td className="py-1.5 pr-3">
                    {i.kind === 'DuplicateFeeLine' ? 'Same fee billed twice' : 'Registration fee on an enrolled student'}
                    {i.openOnlinePayments > 0 && <span className="block text-[10px] text-amber-700">Online payment open: checked with Chapa first</span>}
                  </td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{ETB(i.totalEtb)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums font-semibold">{ETB(i.correctEtb)}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{ETB(i.paidEtb)}</td>
                  <td className="py-1.5">{RESOLUTION[i.resolution] ?? i.resolution}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {resolvable.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-1 flex-1 min-w-[240px]">
            <span className="font-semibold text-slate-600">Reason (recorded with each change)</span>
            <input
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Registration fee was billed twice"
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            />
          </label>
          <Button size="sm" disabled={busy || picked.size === 0 || reason.trim().length < 10} onClick={() => void resolve()}>
            {busy ? 'Checking with Chapa…' : `Resolve selected (${picked.size})`}
          </Button>
        </div>
      )}

      {results && results.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs" role="status">
          {results.map((r) => (
            <li key={r.invoiceNumber} className="flex gap-1.5">
              <CheckCircle className={`w-3.5 h-3.5 shrink-0 ${r.outcome.startsWith('Cancelled') ? 'text-emerald-600' : 'text-amber-600'}`} />
              <span>
                <span className="font-mono">{r.invoiceNumber}</span>: {r.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
