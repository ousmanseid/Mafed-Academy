'use client';

import React, { useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import {
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileCheck,
  Search,
  Filter,
  Eye,
  ShieldCheck,
  Building,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function AdmissionsDocumentsPage() {
  const { documents, verifyDocument } = useAdmissionsStore();
  const [rejectingDocId, setRejectingDocId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleApprove = (docId: string) => {
    verifyDocument(docId, 'Verified');
    setFeedback(`Document ${docId}: this action is not connected to a live service. No verification was recorded.`);
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleRejectSubmit = (docId: string) => {
    if (!rejectReason.trim()) return;
    verifyDocument(docId, 'Rejected', rejectReason);
    setFeedback(`Document ${docId}: this action is not connected to a live service. No rejection was recorded.`);
    setRejectingDocId(null);
    setRejectReason('');
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Document Verification · P-9 / UC-06 / BR-008 / BR-031
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Uploaded Prerequisite Documents & Advisory Audit
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Formal verification of birth certificates, prior transcripts, and transfer clearances with INT-08 advisory rule flags.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Advisory OCR / Rule Flag Policy (BR-031) */}
      <Card className="p-5 bg-gradient-to-r from-blue-50 to-emerald-50/60 border border-blue-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-blue-900">
          <ShieldCheck className="w-4 h-4 text-blue-700" />
          <span>Advisory Rule Check Protocol (BR-031)</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          In accordance with business rule BR-031, automated OCR and algorithmic rule flags (INT-08) are
          strictly <em>advisory</em>. Human admission officer verification is mandatory for every uploaded document
          before an applicant can be advanced to <code>ReadyForDecision</code>.
        </p>
      </Card>

      {/* Rejection Modal / Prompt */}
      {rejectingDocId && (
        <Card className="p-6 bg-white border border-red-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Record Mandatory Document Rejection Reason (UC-06)
            </h3>
            <button
              onClick={() => setRejectingDocId(null)}
              className="text-xs text-slate-400 hover:text-slate-600 font-bold"
            >
              Cancel
            </button>
          </div>

          <p className="text-xs text-slate-600">
            Specify the precise defect (e.g. illegible scan, missing official stamp, incomplete transcript)
            which will be dispatched to the applicant.
          </p>

          <textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            rows={3}
            placeholder="Enter reason for rejection..."
            className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-hidden"
          />

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRejectingDocId(null)}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleRejectSubmit(rejectingDocId)}
              className="bg-red-700 hover:bg-red-800 text-white rounded-xl text-xs font-bold"
            >
              Submit Rejection Notice
            </Button>
          </div>
        </Card>
      )}

      {/* Documents Grid */}
      <div className="space-y-4">
        {documents.map((doc) => (
          <Card
            key={doc.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    {doc.applicationNumber}
                  </span>
                  <span className="text-xs font-bold text-slate-800">{doc.applicantName}</span>
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                    {doc.documentType}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      doc.status === 'Verified'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : doc.status === 'Rejected'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {doc.status.toUpperCase()}
                  </span>
                </div>

                <div className="text-xs text-slate-500 pt-1 flex items-center gap-3">
                  <span className="font-mono text-slate-600">{doc.fileName}</span>
                  <span>{doc.fileSizeKb} KB</span>
                  <span>Uploaded: {doc.uploadedAt}</span>
                </div>
              </div>

              {/* Action Buttons */}
              {doc.status === 'Pending' && (
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => handleApprove(doc.id)}
                    className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Approve & Verify</span>
                  </Button>
                  <Button
                    onClick={() => setRejectingDocId(doc.id)}
                    variant="outline"
                    className="border-red-200 text-red-700 hover:bg-red-50 rounded-xl px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                    <span>Reject Scan</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Advisory Flag (BR-031) */}
            {doc.advisoryRuleFlag && (
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-700 flex items-start gap-2">
                <FileCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-slate-900 block text-[11px]">
                    Automated Advisory Audit (INT-08):
                  </span>
                  <p className="text-[11px] text-slate-600 mt-0.5">{doc.advisoryRuleFlag}</p>
                </div>
              </div>
            )}

            {/* Rejection Reason Display if rejected */}
            {doc.rejectionReason && (
              <div className="p-3 bg-red-50 rounded-2xl border border-red-100 text-xs text-red-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block text-[11px]">Recorded Rejection Notice:</span>
                  <p className="text-[11px] mt-0.5">{doc.rejectionReason}</p>
                </div>
              </div>
            )}

            {/* Verification Sign-off */}
            {doc.verifiedBy && (
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
                <span>Verified by Officer: <strong>{doc.verifiedBy}</strong></span>
                <span>Audit Date: {doc.verifiedAt}</span>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
