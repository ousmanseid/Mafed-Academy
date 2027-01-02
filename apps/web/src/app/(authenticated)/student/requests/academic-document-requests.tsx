'use client';

import { useT } from '@/lib/i18n';
import { readable } from '@/lib/display-text';
import React, { useCallback, useEffect, useState } from 'react';
import { FileText, PlusCircle, RefreshCw, Download, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import Link from '@/components/ui/link';
import { useRouter } from 'next/navigation';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, expireClientCache } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { pdfUrl } from '@/components/student-records/api';
import { money } from '@/components/student-exit/shared';

/**
 * Student side of the Registrar's "Academic Requests" docket: file a transcript / enrollment certificate /
 * recommendation request and follow its status (Submitted → Processing → Issued, or Rejected with a reason).
 * An official transcript is paid first: the request goes on to its payment and reaches the Registrar once it is paid.
 * Self-contained: it talks to /student-services/documents directly and refreshes on the student's live events.
 */

interface MyDocumentRequest {
  id: string;
  reference: string;
  studentId: string;
  studentName: string;
  docType: string;
  docTypeLabel: string;
  isAcademicDocument: boolean;
  purpose: string | null;
  status: 'Submitted' | 'Processing' | 'Verified' | 'Issued' | 'Rejected';
  decisionNote: string | null;
  hasIssuedFile: boolean;
  officialDocumentId: string | null;
  documentNumber: string | null;
  documentStatus: 'Valid' | 'Revoked' | null;
  /** Document fee of an official transcript. Null: nothing to pay. */
  feeInvoiceId: string | null;
  feeEtb: number | null;
  feePaidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const BASE = '/api/v1/student-services/documents';
const LIST_URL = `${BASE}?category=academic&status=All&pageSize=50`;
/** Charged by the server; shown here before the request is sent. */
const TRANSCRIPT_FEE_ETB = 100;
const DOC_TYPES = [
  { value: 'Transcript', label: 'Official transcript' },
  { value: 'GraduationCertificate', label: 'Graduation certificate (after graduation)' },
  { value: 'EnrollmentCertificate', label: 'Enrollment certificate' },
  { value: 'Recommendation', label: 'Recommendation letter' },
];
const STATUS_STYLE: Record<string, string> = {
  Submitted: 'bg-amber-50 text-amber-800 border-amber-200',
  Processing: 'bg-blue-50 text-blue-800 border-blue-200',
  Verified: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Issued: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
};

const awaitingFee = (r: MyDocumentRequest) => r.status === 'Submitted' && !!r.feeInvoiceId && !r.feePaidAt;

function unwrap<T>(json: any): T {
  return json && typeof json === 'object' && 'success' in json && 'data' in json ? json.data : json;
}
function apiMessage(json: any, fallback: string): string {
  const m = json?.error?.message ?? json?.message ?? (typeof json?.error === 'string' ? json.error : null);
  return typeof m === 'string' && m.trim() ? m : fallback;
}
function itemsOf(json: any): MyDocumentRequest[] {
  const body = unwrap<any>(json);
  return Array.isArray(body?.items) ? body.items : [];
}

/** `wards`: the students a guardian may ask for. A student asks for themself and passes nothing. */
export function AcademicDocumentRequests({ wards }: { wards?: Array<{ studentId: string; fullName: string }> } = {}) {
  const tr = useT();
  const router = useRouter();
  const payHref = (r: { feeInvoiceId?: string | null; studentId: string }) =>
    wards ? `/parent/finance?pay=${r.feeInvoiceId}&student=${r.studentId}` : `/student/finance?pay=${r.feeInvoiceId}`;
  const [chosenWard, setChosenWard] = useState('');
  const studentId = wards ? chosenWard || wards[0]?.studentId : undefined;
  const [items, setItems] = useState<MyDocumentRequest[]>(() => itemsOf(getCachedSnapshot<any>(LIST_URL)));
  const [loading, setLoading] = useState(() => !getCachedSnapshot<any>(LIST_URL));
  const [formOpen, setFormOpen] = useState(false);
  const [docType, setDocType] = useState('Transcript');
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    try {
      if (force) expireClientCache(BASE);
      const { ok, data } = await cachedJsonFetch<any>(LIST_URL, { ttlMs: 15_000, force });
      if (ok) setItems(itemsOf(data));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Status changes by the Registrar arrive as a 'students' event for this student (and as a notification).
  useRealtimeSync(['students', 'finance'], () => void load(true));

  const openTypes = new Set(items.filter((r) => ['Submitted', 'Processing', 'Verified'].includes(r.status) && (!studentId || r.studentId === studentId)).map((r) => r.docType));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch(`${BASE}/request`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, docType, purpose: purpose.trim() || undefined }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setFormError(apiMessage(json, 'Your request could not be submitted.'));
        return;
      }
      const created = unwrap<any>(json);
      setPurpose('');
      setFormOpen(false);
      if (created?.feeInvoiceId) {
        expireClientCache(BASE);
        toast.success(tr('Request {0} saved.', [created.reference]), { description: tr('Pay {0} to send it to the Registrar.', [money(created.feeEtb)]) });
        router.push(payHref(created));
        return;
      }
      toast.success(tr('Request {0} submitted.', [created?.reference ?? '']), { description: tr('The Registrar was notified.') });
      await load(true);
    } catch {
      setFormError(tr('Your request could not be submitted. Check your connection and try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const openFile = async (id: string) => {
    const res = await fetch(`${BASE}/${id}/file`, { credentials: 'include', cache: 'no-store' });
    const json = unwrap<any>(await res.json().catch(() => null));
    if (res.ok && json?.downloadUrl) window.open(json.downloadUrl, '_blank', 'noopener');
    else toast.error(apiMessage(json, 'The document could not be opened.'));
  };

  return (
    <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-stitch-gold-700" />{' '}{tr('Academic document requests')}
          </h2>
        </div>
        <div className="flex gap-2">
          <Button aria-label={tr('Refresh')} variant="outline" size="sm" className="text-xs" onClick={() => void load(true)} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button size="sm" className="text-xs" onClick={() => { setFormOpen((o) => !o); setFormError(null); }}>
            {formOpen ? <X className="w-3.5 h-3.5 mr-1" /> : <PlusCircle className="w-3.5 h-3.5 mr-1" />}
            {formOpen ? tr('Cancel') : tr('Request a document')}
          </Button>
        </div>
      </div>

      {formOpen && (
        <form onSubmit={submit} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
          {wards && (
            <label className="block text-[11px] font-semibold text-slate-700">
              {tr('Child')}
              <select value={studentId ?? ''} onChange={(e) => setChosenWard(e.target.value)} className="mt-1 w-full text-xs border border-slate-200 rounded-md px-2 py-2 bg-white">
                {wards.length === 0 && <option value="">{tr('No linked child')}</option>}
                {wards.map((w) => <option key={w.studentId} value={w.studentId}>{w.fullName}</option>)}
              </select>
            </label>
          )}
          <label className="block text-[11px] font-semibold text-slate-700">
            {tr('Document')}
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="mt-1 w-full text-xs border border-slate-200 rounded-md px-2 py-2 bg-white"
            >
              {DOC_TYPES.map((d) => (
                <option key={d.value} value={d.value} disabled={openTypes.has(d.value)}>
                  {tr(d.label)}{openTypes.has(d.value) ? tr(' (already requested)') : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[11px] font-semibold text-slate-700">
            {tr('Purpose (optional)')}
            <textarea
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder={tr('e.g. University application, scholarship, embassy visa')}
              className="mt-1 w-full text-xs border border-slate-200 rounded-md p-2 bg-white"
            />
          </label>
          {docType === 'Transcript' && <p className="text-xs text-slate-700">{tr('The document fee is')}{' '}<strong>{money(TRANSCRIPT_FEE_ETB)}</strong>{tr('. The Registrar starts on the transcript after it is paid.')}</p>}
          {formError && <div role="alert" className="text-[11px] text-red-700">{tr(formError)}</div>}
          <Button type="submit" size="sm" className="text-xs" disabled={submitting || openTypes.has(docType) || (wards !== undefined && !studentId)}>
            {submitting ? tr('Submitting…') : docType === 'Transcript' ? tr('Continue to payment') : tr('Submit request')}
          </Button>
        </form>
      )}

      {items.length === 0 ? (
        <div className="text-xs text-slate-500 py-4 text-center">
          {loading ? tr('Loading your requests…') : tr('You have not requested any academic documents yet.')}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((r) => (
            <li key={r.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {tr(r.docTypeLabel)} <span className="font-mono text-[10px] text-slate-500">{r.reference}</span>
                </div>
                {wards && <div className="text-slate-600">{r.studentName}</div>}
                {r.feeInvoiceId && <div className="text-slate-600">{tr('Document fee {0}: {1}', [money(r.feeEtb ?? 0), r.feePaidAt ? tr('paid') : tr('not paid yet')])}</div>}
                {r.status === 'Verified' && <div className="text-slate-600">{tr('Verified by the Registrar, waiting for the Director.')}</div>}
                {r.documentNumber && <div className="text-slate-600">{tr('Document number {0}{1}', [r.documentNumber, r.documentStatus === 'Revoked' ? tr(' (revoked)') : ''])}</div>}
                {r.purpose && <div className="text-slate-600">{tr('Purpose: {0}', [r.purpose])}</div>}
                {r.decisionNote && (
                  <div className={r.status === 'Rejected' ? 'text-red-700' : 'text-slate-600'}>
                    {r.status === 'Rejected' ? tr('Reason: ') : tr('Registrar: ')}
                    {r.decisionNote}
                  </div>
                )}
                <div className="text-[10px] text-slate-500">
                  {tr('Requested {0} · updated {1}', [new Date(r.createdAt).toLocaleString(), new Date(r.updatedAt).toLocaleString()])}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {r.officialDocumentId && r.documentStatus === 'Valid' && (
                  <a href={pdfUrl(r.officialDocumentId, true)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1843] underline"><Download className="w-3.5 h-3.5" />{' '}{tr('Download PDF')}</a>
                )}
                {r.status === 'Issued' && r.hasIssuedFile && (
                  <Button variant="outline" size="sm" className="text-xs" onClick={() => void openFile(r.id)}>
                    <Download className="w-3.5 h-3.5 mr-1" />{' '}{tr('Download')}
                  </Button>
                )}
                {awaitingFee(r) && <Link href={payHref(r)} className="rounded-lg bg-[#0B1843] px-3 py-2 font-bold text-white">{tr('Pay {0}', [money(r.feeEtb ?? 0)])}</Link>}
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLE[r.status] ?? ''}`}>{awaitingFee(r) ? tr('Waiting for payment') : tr(readable(r.status))}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
