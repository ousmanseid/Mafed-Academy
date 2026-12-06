'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileCheck,
  Eye,
  ShieldCheck,
  Download,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DocumentViewer } from '@/components/documents/document-viewer';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';
import {
  normalizeApplicationRecord,
  NormalizedApplicationRecord,
  NormalizedApplicationDocument,
} from '@/lib/admissions-normalize';

export default function AdmissionsDocumentsPage() {
  const [applications, setApplications] = useState<NormalizedApplicationRecord[]>(() => {
    const cached = getCachedSnapshot<{ data?: any[] }>('/api/v1/admissions/applications');
    return Array.isArray(cached?.data) ? cached.data.map(normalizeApplicationRecord) : [];
  });
  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<{ data?: any[] }>('/api/v1/admissions/applications')?.data,
  );
  const [viewerDoc, setViewerDoc] = useState<NormalizedApplicationDocument | null>(null);
  const [correctionAppNumber, setCorrectionAppNumber] = useState<string | null>(null);
  const [correctionNotes, setCorrectionNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/admissions/applications');
      const { ok, data: json } = await cachedJsonFetch<{ data?: any[] }>(
        '/api/v1/admissions/applications',
        { ttlMs: 15_000, force },
      );
      if (ok && json?.data) {
        setApplications((json.data as any[]).map(normalizeApplicationRecord));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSync(['admissions'], () => void loadData(true, true));

  const docRows = applications.flatMap((app) =>
    app.documents.map((doc) => ({ app, doc })),
  );

  const handleVerifyDocument = async (appNumber: string, docId: string, fileName: string) => {
    const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(appNumber)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'VERIFY_DOCUMENTS',
        documentId: docId,
        notes: `Document "${fileName}" examined and verified in Document Verification console.`,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      invalidateClientCache('/api/v1/admissions/');
      setFeedback(`Document "${fileName}" for ${appNumber} verified and recorded in PostgreSQL.`);
      await loadData(true, true);
    } else {
      setFeedback(`Error: ${json?.error?.message || json?.error || 'Failed to verify document'}`);
    }
  };

  const handleRequestCorrection = async (appNumber: string) => {
    if (correctionNotes.trim().length < 5) return;
    const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(appNumber)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'REQUEST_CORRECTION',
        correctionNotes: correctionNotes.trim(),
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      invalidateClientCache('/api/v1/admissions/');
      setFeedback(`Correction request dispatched to applicant ${appNumber}.`);
      setCorrectionAppNumber(null);
      setCorrectionNotes('');
      await loadData(true, true);
    } else {
      setFeedback(`Error: ${json?.error?.message || json?.error || 'Failed to request correction'}`);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Document Verification · Original Quality Inspection
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Uploaded Prerequisite Documents &amp; Advisory Audit
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Inspect Ministry Grade 8 results, academic transcripts, and clearances at full resolution before admission approval.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadData(false)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="font-bold">✕</button>
        </div>
      )}

      <Card className="p-5 bg-gradient-to-r from-blue-50 to-emerald-50/60 border border-blue-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-blue-900">
          <ShieldCheck className="w-4 h-4 text-blue-700" />
          <span>Human Verification Policy</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Every uploaded academic document must be inspected at full quality using the integrated viewer (zoom, rotation, multi-page PDF support) prior to advancing an application to Finance.
        </p>
      </Card>

      {correctionAppNumber && (
        <Card className="p-6 bg-white border border-amber-300 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Request Replacement Document ({correctionAppNumber})
            </h3>
            <button onClick={() => setCorrectionAppNumber(null)} className="text-xs text-slate-400 font-bold">
              Cancel
            </button>
          </div>
          <textarea
            rows={3}
            value={correctionNotes}
            onChange={(e) => setCorrectionNotes(e.target.value)}
            placeholder="Specify missing stamp, illegible page, or required replacement file..."
            className="w-full p-3 rounded-xl border border-slate-200 text-xs"
          />
          <div className="flex justify-end">
            <Button
              disabled={correctionNotes.trim().length < 5}
              onClick={() => void handleRequestCorrection(correctionAppNumber)}
              className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold"
            >
              Send Correction Request to Applicant
            </Button>
          </div>
        </Card>
      )}

      <div className="space-y-4">
        {docRows.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500">
            {isLoading ? 'Loading uploaded documents...' : 'No submitted application documents found.'}
          </Card>
        ) : (
          docRows.map(({ app, doc }) => (
            <Card key={`${app.id}-${doc.id}`} className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                      className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded hover:underline"
                    >
                      {app.applicationNumber}
                    </Link>
                    <span className="text-xs font-bold text-slate-900">{app.studentFullName}</span>
                    <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                      {doc.docRequirementCode}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        doc.verificationStatus === 'Verified'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {doc.verificationStatus.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-3">
                    <span className="font-mono text-slate-700">{doc.fileName}</span>
                    {doc.byteSize > 0 && <span>{(doc.byteSize / 1024).toFixed(1)} KB</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setViewerDoc(doc)}
                    className="text-xs font-bold"
                  >
                    <Eye className="w-3.5 h-3.5 mr-1" /> Open Viewer
                  </Button>
                  {doc.downloadUrl && (
                    <a
                      href={doc.downloadUrl}
                      download={doc.fileName}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Download
                    </a>
                  )}
                  {doc.verificationStatus !== 'Verified' && (
                    <>
                      <Button
                        size="sm"
                        onClick={() => void handleVerifyDocument(app.applicationNumber, doc.id, doc.fileName)}
                        className="bg-[#0C3B2E] text-white hover:bg-[#07241C] text-xs font-bold"
                      >
                        <FileCheck className="w-3.5 h-3.5 mr-1" /> Verify
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCorrectionAppNumber(app.applicationNumber);
                          setCorrectionNotes('');
                        }}
                        className="border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-bold"
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" /> Request Correction
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      {viewerDoc && (
        <DocumentViewer
          document={viewerDoc}
          title={viewerDoc.docRequirementCode}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </div>
  );
}
