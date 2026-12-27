'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Pager } from '@/components/ui/pager';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';
import { dayText, errorText, pdfUrl, recordsApi } from './api';
import { DocumentReview } from './document-review';

interface Row {
  id: string; reference: string; studentName: string; studentCode: string; docTypeLabel: string; purpose: string | null; status: string;
  handledByName: string | null; verifiedAt: string | null; issuedAt: string | null; updatedAt: string;
  officialDocumentId: string | null; documentNumber: string | null; documentStatus: 'Valid' | 'Revoked' | null;
}
const SIZE = 25;

/** Director: approves or returns verified transcripts and certificates, and revokes issued ones. */
export function DocumentApprovals() {
  const [tab, setTab] = useState<'Verified' | 'Issued'>('Verified');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ status: tab, category: 'academic', page: String(page), pageSize: String(SIZE) });
      setData(await recordsApi(`/api/v1/student-services/documents?${q}`));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [tab, page]);
  useEffect(() => void load(), [load]);
  useRealtimeSync(['registrar'], () => void load());

  const run = async (url: string, body: unknown, done: string) => {
    setBusy(true);
    try {
      await recordsApi(url, body);
      toast.success(done);
      setOpen(null);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
      void load();
    }
  };
  const approve = async (r: Row) => {
    if (await confirmDialog({ title: `Issue the ${r.docTypeLabel.toLowerCase()} of ${r.studentName}?`, message: 'It gets its number and verification code and cannot be changed afterwards.', confirmLabel: 'Approve and issue' }))
      await run(`/api/v1/official-documents/requests/${r.id}/approve`, {}, `${r.docTypeLabel} of ${r.studentName} issued.`);
  };
  const sendBack = async (r: Row) => {
    const note = await promptDialog({ title: 'Return to the Registrar', label: 'What should be corrected?', required: true, minLength: 5, confirmLabel: 'Return' });
    if (note !== null) await run(`/api/v1/official-documents/requests/${r.id}/return`, { note }, 'Returned to the Registrar.');
  };
  const revoke = async (r: Row) => {
    const reason = await promptDialog({ title: `Revoke ${r.documentNumber}?`, message: 'Anyone who checks the document will see that it was revoked. This cannot be undone.', label: 'Reason', required: true, minLength: 5, confirmLabel: 'Revoke', tone: 'danger' });
    if (reason !== null) await run(`/api/v1/official-documents/${r.officialDocumentId}/revoke`, { reason }, `${r.documentNumber} revoked.`);
  };

  return (
    <Card className="space-y-3 border-stitch-border bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">Transcripts and certificates {data ? `(${data.total})` : ''}</h2>
        <div className="flex gap-1.5">
          {(['Verified', 'Issued'] as const).map((t) => (
            <Button key={t} size="sm" variant={tab === t ? 'primary' : 'outline'} aria-pressed={tab === t} onClick={() => { setTab(t); setPage(1); setOpen(null); setData(null); }}>
              {t === 'Verified' ? 'Waiting for approval' : 'Issued'}
            </Button>
          ))}
        </div>
      </div>
      {error && <p role="alert" className="text-xs text-rose-700">{error} <button type="button" className="underline" onClick={() => void load()}>Retry</button></p>}
      {!data && !error && <p role="status" className="py-6 text-center text-xs text-slate-500">Loading…</p>}
      {data?.items.length === 0 && <p className="py-6 text-center text-xs text-slate-500">{tab === 'Verified' ? 'Nothing is waiting.' : 'No documents have been issued yet.'}</p>}
      <ul className="divide-y divide-slate-100">
        {data?.items.map((r) => (
          <li key={r.id} className="space-y-3 py-3 text-xs text-slate-700">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">{r.studentName} <span className="font-mono text-xs font-normal text-slate-500">{r.studentCode}</span></p>
                <p><strong>{r.docTypeLabel}</strong> · {r.documentNumber ?? r.reference}{r.purpose ? ` · ${r.purpose}` : ''}</p>
                <p className="text-slate-500">{tab === 'Verified' ? `Verified by ${r.handledByName ?? 'the Registrar'}, ${dayText(r.verifiedAt)}` : `Issued ${dayText(r.issuedAt)}`}</p>
              </div>
              <div className="flex items-center gap-2">
                {tab === 'Verified' && <Button size="sm" variant="outline" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Close' : 'Review'}</Button>}
                {tab === 'Issued' && r.documentStatus === 'Valid' && (
                  <>
                    <a className="font-semibold text-[#0B1843] underline" href={pdfUrl(r.officialDocumentId!)} target="_blank" rel="noopener">Open PDF</a>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void revoke(r)}>Revoke</Button>
                  </>
                )}
                {r.documentStatus === 'Revoked' && <span className="font-bold text-rose-800">Revoked</span>}
              </div>
            </div>
            {open === r.id && (
              <DocumentReview requestId={r.id} refreshKey={r.updatedAt}>
                {(ready) => (
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!ready || busy} onClick={() => void approve(r)}>Approve and issue</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void sendBack(r)}>Return to the Registrar</Button>
                  </div>
                )}
              </DocumentReview>
            )}
          </li>
        ))}
      </ul>
      {data && <Pager offset={(page - 1) * SIZE} pageSize={SIZE} shown={data.items.length} total={data.total} onChange={(o) => setPage(o / SIZE + 1)} />}
    </Card>
  );
}
