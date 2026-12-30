'use client';

import { sectionLabel, readable } from '@/lib/display-text';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  RefreshCw,
  Search,
  X,
  PlayCircle,
  CheckCircle2,
  XCircle,
  Paperclip,
  Clock,
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, expireClientCache } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { VerifyDocument } from '@/components/student-records/document-review';
import { pdfUrl } from '@/components/student-records/api';

type RequestStatus = 'Submitted' | 'Processing' | 'Verified' | 'Issued' | 'Rejected';

interface DocumentRequestRow {
  id: string;
  reference: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  gradeName: string | null;
  sectionName: string | null;
  docType: string;
  docTypeLabel: string;
  isAcademicDocument: boolean;
  purpose: string | null;
  status: RequestStatus;
  decisionNote: string | null;
  requesterName: string | null;
  requesterRole: 'Student' | 'Guardian' | 'Staff' | 'Unknown';
  handledByName: string | null;
  hasIssuedFile: boolean;
  /** Set when a transcript or graduation certificate was issued. */
  officialDocumentId: string | null;
  documentNumber: string | null;
  documentStatus: 'Valid' | 'Revoked' | null;
  /** Document fee of a transcript a family asked for. Null: nothing to pay. */
  feeInvoiceId: string | null;
  feeEtb: number | null;
  feePaidAt: string | null;
  createdAt: string;
  processingStartedAt: string | null;
  issuedAt: string | null;
  decidedAt: string | null;
  updatedAt: string;
  allowedNextStatuses: RequestStatus[];
}

interface HistoryEntry {
  id: string;
  action: string;
  reason: string | null;
  actorRole: string | null;
  actorName: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  createdAt: string;
}

interface ListResponse {
  items: DocumentRequestRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<RequestStatus, number>;
}

const BASE = '/api/v1/student-services/documents';
const PAGE_SIZE = 25;
const STATUS_TABS: Array<{ key: string; label: string }> = [
  { key: 'Open', label: 'Open' },
  { key: 'Submitted', label: 'Submitted' },
  { key: 'Processing', label: 'Processing' },
  { key: 'Verified', label: 'Waiting for approval' },
  { key: 'Issued', label: 'Issued' },
  { key: 'Rejected', label: 'Rejected' },
  { key: 'All', label: 'All' },
];
const DOC_TYPES = [
  { value: '', label: 'All document types' },
  { value: 'Transcript', label: 'Official transcript' },
  { value: 'GraduationCertificate', label: 'Graduation certificate' },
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

function unwrap<T>(json: any): T {
  return json && typeof json === 'object' && 'success' in json && 'data' in json ? json.data : json;
}

function apiMessage(json: any, fallback: string): string {
  const m = json?.error?.message ?? json?.message ?? (typeof json?.error === 'string' ? json.error : null);
  return typeof m === 'string' && m.trim() ? m : fallback;
}

const fmt = (v: string | null | undefined) => (v ? new Date(v).toLocaleString() : '—');

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLE[status] ?? 'bg-slate-50 text-slate-700 border-slate-200'}`}>
      {readable(status)}
    </span>
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

export default function RegistrarRequestsPage() {
  const [status, setStatus] = useState('Open');
  const [docType, setDocType] = useState('');
  const [category, setCategory] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const listUrl = (() => {
    const p = new URLSearchParams({ status, page: String(page), pageSize: String(PAGE_SIZE) });
    if (docType) p.set('docType', docType);
    if (category) p.set('category', category);
    if (search) p.set('q', search);
    return `${BASE}?${p.toString()}`;
  })();

  const [list, setList] = useState<ListResponse | null>(() => {
    const cached = getCachedSnapshot<any>(listUrl);
    return cached ? unwrap<ListResponse>(cached) : null;
  });
  const [isLoading, setIsLoading] = useState(() => !getCachedSnapshot<any>(listUrl));
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<(DocumentRequestRow & { history: HistoryEntry[] }) | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueNote, setIssueNote] = useState('');
  const [issueFile, setIssueFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Debounced search: one request after typing stops.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const listUrlRef = useRef(listUrl);
  listUrlRef.current = listUrl;

  const loadList = useCallback(async (silent = false, force = false) => {
    const url = listUrlRef.current;
    if (!silent && (force || !getCachedSnapshot(url))) setIsLoading(true);
    try {
      if (force) expireClientCache(BASE);
      const { ok, data } = await cachedJsonFetch<any>(url, { ttlMs: 15_000, force });
      if (url !== listUrlRef.current) return; // a newer filter set replaced this one
      if (ok && data) {
        setList(unwrap<ListResponse>(data));
        setLoadError(null);
      } else {
        setLoadError(apiMessage(data, 'Requests could not be loaded.'));
      }
    } catch {
      setLoadError('Requests could not be loaded. Check your connection and refresh.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;

  const loadDetail = useCallback(async (id: string, silent = false) => {
    if (!silent) setDetailLoading(true);
    try {
      const res = await fetch(`${BASE}/${id}`, { credentials: 'include', cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (selectedIdRef.current !== id) return;
      if (res.ok) setDetail(unwrap(json));
      else if (!silent) toast.error(apiMessage(json, 'The request could not be loaded.'));
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [listUrl, loadList]);

  useEffect(() => {
    setRejectOpen(false);
    setIssueOpen(false);
    setRejectReason('');
    setIssueNote('');
    setIssueFile(null);
    if (selectedId) void loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId, loadDetail]);

  // Set when this tab just refreshed after its own decision, so the echo of that decision on the live stream
  // does not fetch the same data a second time.
  const lastLocalRefreshRef = useRef(0);

  useRealtimeSync(['registrar'], () => {
    if (Date.now() - lastLocalRefreshRef.current < 2000) return;
    void loadList(true, true);
    if (selectedIdRef.current) void loadDetail(selectedIdRef.current, true);
  });

  const refreshAll = () => {
    void loadList(false, true);
    if (selectedId) void loadDetail(selectedId, true);
  };

  const transition = async (to: RequestStatus, note?: string, issuedFileId?: string) => {
    if (!detail || pendingAction) return;
    setPendingAction(to);
    try {
      const res = await fetch(`${BASE}/${detail.id}/status`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: to, note: note || undefined, issuedFileId: issuedFileId || undefined }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(apiMessage(json, 'The request could not be updated.'));
        // A 409 means someone else decided it: show the current state.
        if (res.status === 409) refreshAll();
        return;
      }
      const verb = to === 'Processing' ? 'is now in processing' : to === 'Issued' ? 'was marked issued' : 'was rejected';
      toast.success(`${detail.reference} ${verb}.`, { description: 'The requester was notified.' });
      setRejectOpen(false);
      setIssueOpen(false);
      setRejectReason('');
      setIssueNote('');
      setIssueFile(null);
      lastLocalRefreshRef.current = Date.now();
      refreshAll();
    } catch {
      toast.error('The request could not be updated. Check your connection and try again.');
    } finally {
      setPendingAction(null);
    }
  };

  const submitIssue = async () => {
    if (!detail || pendingAction) return;
    let fileId: string | undefined;
    if (issueFile) {
      setPendingAction('Upload');
      try {
        const dataUrl = await readFileAsDataUrl(issueFile);
        const res = await fetch('/api/v1/files/upload', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileDataUrl: dataUrl, mimeType: issueFile.type || 'application/pdf', originalName: issueFile.name }),
        });
        const json = unwrap<any>(await res.json().catch(() => null));
        if (!res.ok || !json?.id) {
          toast.error(apiMessage(json, 'The document file could not be uploaded.'));
          return;
        }
        fileId = json.id;
      } catch {
        toast.error('The document file could not be uploaded.');
        return;
      } finally {
        setPendingAction(null);
      }
    }
    await transition('Issued', issueNote.trim(), fileId);
  };

  const downloadIssued = async () => {
    if (!detail) return;
    const res = await fetch(`${BASE}/${detail.id}/file`, { credentials: 'include', cache: 'no-store' });
    const json = unwrap<any>(await res.json().catch(() => null));
    if (res.ok && json?.downloadUrl) window.open(json.downloadUrl, '_blank', 'noopener');
    else toast.error(apiMessage(json, 'The issued document could not be opened.'));
  };

  const items = list?.items ?? [];
  const counts = list?.counts ?? { Submitted: 0, Processing: 0, Verified: 0, Issued: 0, Rejected: 0 };
  const tabCount = (key: string) =>
    key === 'Open'
      ? counts.Submitted + counts.Processing + counts.Verified
      : key === 'All'
        ? counts.Submitted + counts.Processing + counts.Verified + counts.Issued + counts.Rejected
        : counts[key as RequestStatus] ?? 0;
  const totalPages = Math.max(1, Math.ceil((list?.total ?? 0) / PAGE_SIZE));
  const busy = pendingAction !== null;
  const rejectValid = rejectReason.trim().length >= 5;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Academic Requests</h1>
        </div>
        <Button variant="outline" size="sm" onClick={refreshAll} className="text-xs self-start" disabled={isLoading}>
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>


      <Card className="p-4 bg-white border-stitch-border shadow-xs space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setStatus(t.key);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                status === t.key
                  ? 'bg-[#0B1843] text-white border-[#0B1843]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label} <span>({tabCount(t.key)})</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by student name or student code"
              className="w-full pl-8 pr-8 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-stitch-gold/40"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchInput('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select aria-label="Kind of request"
            value={docType}
            onChange={(e) => {
              setDocType(e.target.value);
              if (e.target.value) setCategory('');
              setPage(1);
            }}
            className="text-xs border border-slate-200 rounded-lg px-2 py-2 bg-white"
          >
            {DOC_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Documents and inquiries"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              if (e.target.value) setDocType('');
              setPage(1);
            }}
            className="text-xs border border-slate-200 rounded-lg px-2 py-2 bg-white"
          >
            <option value="">Documents and inquiries</option>
            <option value="academic">Academic documents only</option>
            <option value="inquiry">Guardian inquiries only</option>
          </select>
        </div>
      </Card>

      {loadError && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{loadError}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className={`p-4 bg-white border-stitch-border shadow-xs ${selectedId ? 'lg:col-span-3' : 'lg:col-span-5'}`}>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
            <FileText className="w-4 h-4 text-stitch-gold-700" />
            <span>Requests ({list?.total ?? 0})</span>
          </h2>
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Reference</th>
                  <th className="py-2.5 px-3">Student</th>
                  <th className="py-2.5 px-3">Grade</th>
                  <th className="py-2.5 px-3">Document</th>
                  <th className="py-2.5 px-3">Requested by</th>
                  <th className="py-2.5 px-3">Submitted</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      {isLoading ? 'Loading requests…' : 'No requests match these filters.'}
                    </td>
                  </tr>
                ) : (
                  items.map((req) => (
                    <tr
                      key={req.id}
                      onClick={() => setSelectedId(req.id)}
                      className={`cursor-pointer transition-colors ${selectedId === req.id ? 'bg-amber-50/60' : 'hover:bg-slate-50/50'}`}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-[#0B1843]">{req.reference}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{req.studentName}</div>
                        <div className="text-[10px] font-mono text-slate-500">{req.studentCode}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        {req.gradeName ?? '—'}
                        {req.sectionName ? ` · ${req.sectionName}` : ''}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900">
                        {req.isAcademicDocument ? req.docTypeLabel : `Inquiry: ${req.docTypeLabel}`}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-800">{req.requesterName ?? '—'}</div>
                        <div className="text-[10px] text-slate-500">{req.requesterRole}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-500">{fmt(req.createdAt)}</td>
                      <td className="py-3 px-3">
                        <StatusBadge status={req.status} />
                        {req.status === 'Submitted' && req.feeInvoiceId && <div className="mt-1 text-[10px] text-slate-600">{req.feePaidAt ? 'Fee paid' : 'Fee not paid'}</div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-3 text-xs text-slate-500">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-1">
                <Button aria-label="Previous page" variant="outline" size="sm" disabled={page <= 1 || isLoading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </Button>
                <Button aria-label="Next page" variant="outline" size="sm" disabled={page >= totalPages || isLoading} onClick={() => setPage((p) => p + 1)}>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>

        {selectedId && (
          <Card className="p-4 bg-white border-stitch-border shadow-xs lg:col-span-2 space-y-4 self-start">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Request detail</div>
                <div className="font-mono font-bold text-[#0B1843]">{detail?.reference ?? '…'}</div>
              </div>
              <button type="button" aria-label="Close detail" onClick={() => setSelectedId(null)} className="text-slate-500 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading && !detail ? (
              <div className="text-xs text-slate-500 py-6 text-center">Loading request…</div>
            ) : detail ? (
              <>
                <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-xs">
                  <dt className="text-slate-500">Status</dt>
                  <dd className="col-span-2"><StatusBadge status={detail.status} /></dd>
                  <dt className="text-slate-500">Student</dt>
                  <dd className="col-span-2 font-semibold text-slate-900">
                    {detail.studentName} <span className="font-mono text-slate-500">({detail.studentCode})</span>
                  </dd>
                  <dt className="text-slate-500">Grade</dt>
                  <dd className="col-span-2">{detail.gradeName ?? '—'}{detail.sectionName ? ` · ${sectionLabel(detail.sectionName)}` : ''}</dd>
                  <dt className="text-slate-500">Document</dt>
                  <dd className="col-span-2">{detail.isAcademicDocument ? detail.docTypeLabel : `Guardian inquiry: ${detail.docTypeLabel}`}</dd>
                  <dt className="text-slate-500">Requested by</dt>
                  <dd className="col-span-2">{detail.requesterName ?? '—'} <span className="text-slate-500">({detail.requesterRole})</span></dd>
                  <dt className="text-slate-500">{detail.isAcademicDocument ? 'Purpose' : 'Message'}</dt>
                  <dd className="col-span-2 whitespace-pre-wrap">{detail.purpose || '—'}</dd>
                  {detail.feeInvoiceId && (
                    <>
                      <dt className="text-slate-500">Document fee</dt>
                      <dd className="col-span-2">ETB {detail.feeEtb}, {detail.feePaidAt ? `paid ${fmt(detail.feePaidAt)}` : 'not paid yet. You can start when it is paid.'}</dd>
                    </>
                  )}
                  <dt className="text-slate-500">Submitted</dt>
                  <dd className="col-span-2">{fmt(detail.createdAt)}</dd>
                  {detail.processingStartedAt && (
                    <>
                      <dt className="text-slate-500">Processing since</dt>
                      <dd className="col-span-2">{fmt(detail.processingStartedAt)}</dd>
                    </>
                  )}
                  {detail.decidedAt && (
                    <>
                      <dt className="text-slate-500">Decided</dt>
                      <dd className="col-span-2">{fmt(detail.decidedAt)}</dd>
                    </>
                  )}
                  <dt className="text-slate-500">Handled by</dt>
                  <dd className="col-span-2">{detail.handledByName ?? '—'}</dd>
                  {detail.decisionNote && (
                    <>
                      <dt className="text-slate-500">{detail.status === 'Rejected' ? 'Rejection reason' : 'Registrar note'}</dt>
                      <dd className="col-span-2 whitespace-pre-wrap">{detail.decisionNote}</dd>
                    </>
                  )}
                </dl>

                {detail.hasIssuedFile && (
                  <Button variant="outline" size="sm" className="text-xs" onClick={() => void downloadIssued()}>
                    <Download className="w-3.5 h-3.5 mr-1" /> Open issued document
                  </Button>
                )}

                {detail.documentNumber && (
                  <p className="text-xs">
                    {detail.documentNumber}{' · '}
                    {detail.documentStatus === 'Valid'
                      ? <a className="font-semibold text-[#0B1843] underline" href={pdfUrl(detail.officialDocumentId!)} target="_blank" rel="noopener">Open PDF</a>
                      : <span className="font-bold text-rose-800">Revoked</span>}
                  </p>
                )}
                {detail.status === 'Verified' && <p className="text-xs text-slate-600">Waiting for the Director&apos;s approval.</p>}
                {detail.status === 'Processing' && ['Transcript', 'GraduationCertificate', 'TransferTranscript'].includes(detail.docType) && (
                  <div className="border-t border-slate-100 pt-3">
                    <VerifyDocument key={detail.id} requestId={detail.id} onDone={(issued) => { toast.success(`${detail.reference} was ${issued ? 'issued' : 'sent to the Director'}.`); refreshAll(); }} />
                  </div>
                )}

                {detail.allowedNextStatuses.length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Decision</div>
                    <div className="flex flex-wrap gap-2">
                      {detail.allowedNextStatuses.includes('Processing') && (
                        <Button size="sm" className="text-xs" disabled={busy} onClick={() => void transition('Processing')}>
                          <PlayCircle className="w-3.5 h-3.5 mr-1" />
                          {pendingAction === 'Processing' ? 'Starting…' : 'Start processing'}
                        </Button>
                      )}
                      {detail.allowedNextStatuses.includes('Issued') && (
                        <Button size="sm" className="text-xs" disabled={busy} onClick={() => { setIssueOpen((o) => !o); setRejectOpen(false); }}>
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Mark issued
                        </Button>
                      )}
                      {detail.allowedNextStatuses.includes('Rejected') && (
                        <Button variant="danger" size="sm" className="text-xs" disabled={busy} onClick={() => { setRejectOpen((o) => !o); setIssueOpen(false); }}>
                          <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                        </Button>
                      )}
                    </div>

                    {issueOpen && (
                      <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Note to the requester (optional)
                          <textarea
                            value={issueNote}
                            onChange={(e) => setIssueNote(e.target.value)}
                            maxLength={1000}
                            rows={2}
                            placeholder="e.g. Collect the sealed copy at the Registrar office."
                            className="mt-1 w-full text-xs border border-slate-200 rounded-md p-2 bg-white"
                          />
                        </label>
                        <div className="flex items-center gap-2 text-[11px]">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="application/pdf,image/png,image/jpeg"
                            className="hidden"
                            onChange={(e) => setIssueFile(e.target.files?.[0] ?? null)}
                          />
                          <Button variant="outline" size="sm" className="text-xs" disabled={busy} onClick={() => fileInputRef.current?.click()}>
                            <Paperclip className="w-3.5 h-3.5 mr-1" /> {issueFile ? 'Change file' : 'Attach issued document (optional)'}
                          </Button>
                          {issueFile && <span className="truncate text-slate-600">{issueFile.name}</span>}
                        </div>
                        <Button size="sm" className="text-xs" disabled={busy} onClick={() => void submitIssue()}>
                          {pendingAction === 'Upload' ? 'Uploading…' : pendingAction === 'Issued' ? 'Saving…' : 'Confirm issued'}
                        </Button>
                      </div>
                    )}

                    {rejectOpen && (
                      <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/40 p-3">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Reason (required, shown to the requester)
                          <textarea
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            maxLength={1000}
                            rows={3}
                            className="mt-1 w-full text-xs border border-slate-200 rounded-md p-2 bg-white"
                          />
                        </label>
                        {!rejectValid && rejectReason.length > 0 && (
                          <div className="text-[11px] text-red-700">Write at least 5 characters.</div>
                        )}
                        <Button
                          variant="danger"
                          size="sm"
                          className="text-xs"
                          disabled={busy || !rejectValid}
                          onClick={() => void transition('Rejected', rejectReason.trim())}
                        >
                          {pendingAction === 'Rejected' ? 'Rejecting…' : 'Confirm rejection'}
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                <div className="border-t border-slate-100 pt-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">History</div>
                  {detail.history.length === 0 ? (
                    <div className="text-xs text-slate-500">No recorded events.</div>
                  ) : (
                    <ol className="space-y-2">
                      {detail.history.map((h) => (
                        <li key={h.id} className="flex gap-2 text-xs">
                          <Clock className="w-3.5 h-3.5 mt-0.5 text-slate-500 shrink-0" />
                          <div>
                            <div className="text-slate-800">
                              {h.action === 'DOCUMENT_REQUESTED'
                                ? 'Request submitted'
                                : `${readable(h.fromStatus) || '—'} → ${readable(h.toStatus) || '—'}`}
                              <span className="text-slate-500"> · {h.actorName ?? 'System'}</span>
                            </div>
                            {h.reason && <div className="text-slate-600 whitespace-pre-wrap">{h.reason}</div>}
                            <div className="text-[10px] text-slate-500">{fmt(h.createdAt)}</div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 py-6 text-center">The request could not be loaded.</div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
