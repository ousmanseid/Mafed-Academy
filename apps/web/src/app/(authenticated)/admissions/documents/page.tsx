'use client';

import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import Link from '@/components/ui/link';
import {
  XCircle,
  AlertTriangle,
  FileCheck,
  Eye,
  Download,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DocumentViewer } from '@/components/documents/document-viewer';
import { DocumentStatusBadge, documentState } from '@/components/admission/document-check';
import { ApplicationFilterBar, useApplicationList } from '@/components/admission/application-filters';
import { invalidateClientCache } from '@/lib/client-cache';
import type { NormalizedApplicationDocument } from '@/lib/admissions-normalize';
import { toast } from '@/lib/toast';

export default function AdmissionsDocumentsPage() {
  const list = useApplicationList();
  const { rows: applications, isLoading, reload: loadData } = list;
  const documentCheck = list.filters.applied.documents;
  const [viewerDoc, setViewerDoc] = useState<NormalizedApplicationDocument | null>(null);
  const [correctionAppNumber, setCorrectionAppNumber] = useState<string | null>(null);
  const [correctionNotes, setCorrectionNotes] = useState('');
  const [busy, setBusy] = useState(false);
  /** One save at a time: a second click never sends a second email. */
  const once = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch {
      toast.error('The change could not be saved. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const docRows = applications.flatMap((app) =>
    app.documents.filter((doc) => !documentCheck || documentState(doc) === documentCheck).map((doc) => ({ app, doc })),
  );

  const handleVerifyDocument = async (appNumber: string, docId: string, fileName: string) => {
    const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(appNumber)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'VERIFY_DOCUMENTS',
        documentId: docId,
        notes: `Document "${fileName}" reviewed and accepted.`,
      }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      invalidateClientCache('/api/v1/admissions/');
      toast.success(`Document "${fileName}" for ${appNumber} accepted.`);
      await loadData(true, true);
    } else {
      toast.error(`${json?.error?.message || json?.error || 'Failed to verify document'}`);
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
      toast.success(`Correction request sent to applicant ${appNumber}.`);
      setCorrectionAppNumber(null);
      setCorrectionNotes('');
      await loadData(true, true);
    } else {
      toast.error(`${json?.error?.message || json?.error || 'Failed to request correction'}`);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
            Applicant documents
          </h1>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadData(false, true)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>


      {correctionAppNumber && (
        <Card className="p-6 bg-white border border-amber-300 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Request Replacement Document ({correctionAppNumber})
            </h2>
            <button onClick={() => setCorrectionAppNumber(null)} className="text-xs text-slate-500 font-bold">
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
              disabled={busy || correctionNotes.trim().length < 5}
              onClick={() => void once(() => handleRequestCorrection(correctionAppNumber))}
              className="bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold"
            >
              Send Correction Request to Applicant
            </Button>
          </div>
        </Card>
      )}

      <ApplicationFilterBar list={list} show={['documents', 'status', 'grade', 'from', 'to']} resultCount={docRows.length} />

      <div className="space-y-4">
        {docRows.length === 0 ? (
          <Card className="p-8 text-center text-xs text-slate-500">
            {isLoading ? 'Loading uploaded documents...' : list.filters.active ? 'No documents match these filters.' : 'No submitted application documents found.'}
          </Card>
        ) : (
          docRows.map(({ app, doc }) => (
            <Card key={`${app.id}-${doc.id}`} className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                      className="font-mono text-xs font-bold text-[#0B1843] bg-[#F2F4FA] border border-[#D4DCF0] px-2 py-0.5 rounded hover:underline"
                    >
                      {app.applicationNumber}
                    </Link>
                    <span className="text-xs font-bold text-slate-900">{app.studentFullName}</span>
                    <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                      {readable(doc.docRequirementCode)}
                    </span>
                    <DocumentStatusBadge doc={doc} />
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-3">
                    <span className="font-mono text-slate-700">{doc.fileName}</span>
                    {doc.byteSize > 0 && <span>{(doc.byteSize / 1024).toFixed(1)} KB</span>}
                  </div>
                  {doc.verificationStatus !== 'Verified' && doc.check?.summary && <p className="text-xs text-slate-700">{doc.check.summary}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setViewerDoc(doc)}
                    className="text-xs font-bold"
                  >
                    <Eye className="w-3.5 h-3.5 mr-1" /> Open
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
                  {doc.verificationStatus !== 'Verified' && doc.check?.status !== 'Processing' && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void once(() => handleVerifyDocument(app.applicationNumber, doc.id, doc.fileName))}
                        className="bg-[#0B1843] text-white hover:bg-[#07102E] text-xs font-bold"
                      >
                        <FileCheck className="w-3.5 h-3.5 mr-1" /> {documentState(doc) === 'VerificationFailed' ? 'Accept anyway' : 'Accept'}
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
          title={readable(viewerDoc.docRequirementCode)}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </div>
  );
}
