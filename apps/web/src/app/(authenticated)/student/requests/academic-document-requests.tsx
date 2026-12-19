'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileText, PlusCircle, RefreshCw, Download, X } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';
import { toast } from '@/lib/toast';

/**
 * Student side of the Registrar's "Academic Requests" docket: file a transcript / enrollment certificate /
 * recommendation request and follow its status (Submitted → Processing → Issued, or Rejected with a reason).
 * Self-contained: it talks to /student-services/documents directly and refreshes on the student's live events.
 */

interface MyDocumentRequest {
  id: string;
  reference: string;
  docType: string;
  docTypeLabel: string;
  isAcademicDocument: boolean;
  purpose: string | null;
  status: 'Submitted' | 'Processing' | 'Issued' | 'Rejected';
  decisionNote: string | null;
  hasIssuedFile: boolean;
  createdAt: string;
  updatedAt: string;
}

const BASE = '/api/v1/student-services/documents';
const LIST_URL = `${BASE}?category=academic&status=All&pageSize=50`;
const DOC_TYPES = [
  { value: 'Transcript', label: 'Official transcript' },
  { value: 'EnrollmentCertificate', label: 'Enrollment certificate' },
  { value: 'Recommendation', label: 'Recommendation letter' },
];
const STATUS_STYLE: Record<string, string> = {
  Submitted: 'bg-amber-50 text-amber-800 border-amber-200',
  Processing: 'bg-blue-50 text-blue-800 border-blue-200',
  Issued: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Rejected: 'bg-red-50 text-red-700 border-red-200',
};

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

export function AcademicDocumentRequests() {
  const [items, setItems] = useState<MyDocumentRequest[]>(() => itemsOf(getCachedSnapshot<any>(LIST_URL)));
  const [loading, setLoading] = useState(() => !getCachedSnapshot<any>(LIST_URL));
  const [formOpen, setFormOpen] = useState(false);
  const [docType, setDocType] = useState('Transcript');
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    try {
      if (force) invalidateClientCache(BASE);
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
  useRealtimeSync(['students'], () => void load(true));

  const openTypes = new Set(items.filter((r) => r.status === 'Submitted' || r.status === 'Processing').map((r) => r.docType));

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
        body: JSON.stringify({ docType, purpose: purpose.trim() || undefined }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setFormError(apiMessage(json, 'Your request could not be submitted.'));
        return;
      }
      const created = unwrap<any>(json);
      toast.success(`Request ${created?.reference ?? ''} submitted.`, { description: 'The Registrar was notified.' });
      setPurpose('');
      setFormOpen(false);
      await load(true);
    } catch {
      setFormError('Your request could not be submitted. Check your connection and try again.');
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
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-stitch-gold-700" /> Academic document requests
          </h3>
          <p className="text-[11px] text-slate-500">Transcripts, enrollment certificates and recommendation letters from the Registrar.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="text-xs" onClick={() => void load(true)} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button size="sm" className="text-xs" onClick={() => { setFormOpen((o) => !o); setFormError(null); }}>
            {formOpen ? <X className="w-3.5 h-3.5 mr-1" /> : <PlusCircle className="w-3.5 h-3.5 mr-1" />}
            {formOpen ? 'Cancel' : 'Request a document'}
          </Button>
        </div>
      </div>

      {formOpen && (
        <form onSubmit={submit} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
          <label className="block text-[11px] font-semibold text-slate-700">
            Document
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="mt-1 w-full text-xs border border-slate-200 rounded-md px-2 py-2 bg-white"
            >
              {DOC_TYPES.map((d) => (
                <option key={d.value} value={d.value} disabled={openTypes.has(d.value)}>
                  {d.label}{openTypes.has(d.value) ? ' (already requested)' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[11px] font-semibold text-slate-700">
            Purpose (optional)
            <textarea
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="e.g. University application, scholarship, embassy visa"
              className="mt-1 w-full text-xs border border-slate-200 rounded-md p-2 bg-white"
            />
          </label>
          {formError && <div className="text-[11px] text-red-700">{formError}</div>}
          <Button type="submit" size="sm" className="text-xs" disabled={submitting || openTypes.has(docType)}>
            {submitting ? 'Submitting…' : 'Submit request'}
          </Button>
        </form>
      )}

      {items.length === 0 ? (
        <div className="text-xs text-slate-400 py-4 text-center">
          {loading ? 'Loading your requests…' : 'You have not requested any academic documents yet.'}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((r) => (
            <li key={r.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">
                  {r.docTypeLabel} <span className="font-mono text-[10px] text-slate-500">{r.reference}</span>
                </div>
                {r.purpose && <div className="text-slate-600">Purpose: {r.purpose}</div>}
                {r.decisionNote && (
                  <div className={r.status === 'Rejected' ? 'text-red-700' : 'text-slate-600'}>
                    {r.status === 'Rejected' ? 'Reason: ' : 'Registrar: '}
                    {r.decisionNote}
                  </div>
                )}
                <div className="text-[10px] text-slate-400">
                  Requested {new Date(r.createdAt).toLocaleString()} · updated {new Date(r.updatedAt).toLocaleString()}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {r.status === 'Issued' && r.hasIssuedFile && (
                  <Button variant="outline" size="sm" className="text-xs" onClick={() => void openFile(r.id)}>
                    <Download className="w-3.5 h-3.5 mr-1" /> Download
                  </Button>
                )}
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLE[r.status] ?? ''}`}>{r.status}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
