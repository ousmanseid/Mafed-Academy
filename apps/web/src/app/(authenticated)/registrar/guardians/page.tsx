'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  UserCheck,
  ShieldCheck,
  FileText,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Clock,
  Eye,
  Search,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { GuardianLinkVerificationItem } from '@/lib/registrar-data';

export default function RegistrarGuardiansPage() {
  const { guardianRequests, verifyGuardianLink } = useRegistrarStore();

  const [selectedRequestForReview, setSelectedRequestForReview] = useState<GuardianLinkVerificationItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [decisionNotice, setDecisionNotice] = useState<string | null>(null);

  const pendingRequests = guardianRequests.filter((r) => r.status === 'Pending');
  const processedRequests = guardianRequests.filter((r) => r.status !== 'Pending');

  const handleApprove = (reqId: string) => {
    verifyGuardianLink(reqId, true, 'Original supporting legal certificate verified against municipal civil registry.');
    setDecisionNotice(`Guardian link request approved. Portal IC-04 access unlocked for parent.`);
    setSelectedRequestForReview(null);
  };

  const handleReject = (reqId: string) => {
    if (!rejectReason.trim()) return;
    verifyGuardianLink(reqId, false, rejectReason.trim());
    setDecisionNotice(`Guardian link request rejected with recorded justification.`);
    setSelectedRequestForReview(null);
    setRejectReason('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <UserCheck className="w-4 h-4" />
            <span>Guardian Relationship Verification Gate · IC-03, IC-04</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Guardian & Ward Linking Verification
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Auditing parental guardianship affidavits to authorize student academic records and financial access
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-bold text-blue-800">
            {pendingRequests.length} Pending Verifications
          </span>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Statutory verification of legal guardian relationships (IC-03, IC-04). Unverified links cannot view private academic or financial data."
      />

      {decisionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {decisionNotice}
          </span>
          <button onClick={() => setDecisionNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Pending Queue Card */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>Pending Legal Custody Inquiries ({pendingRequests.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Review municipal kebele affidavits, birth certificates, or guardianship decrees
            </p>
          </div>
        </div>

        {pendingRequests.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs">
            No pending guardian relationship requests in queue.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="p-5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{req.parentName}</h4>
                    <div className="text-[11px] text-slate-500">
                      National ID: <span className="font-mono text-slate-700">{req.parentNationalId}</span> • Relationship: <strong className="text-slate-800">{req.relationshipType}</strong>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                    Awaiting Review
                  </span>
                </div>

                <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Requested Ward:</span>
                    <strong className="text-slate-800">{req.studentName}</strong>
                  </div>
                  <div className="flex justify-between font-mono">
                    <span className="text-slate-500">Permanent ID:</span>
                    <strong className="text-stitch-primary">{req.studentCode}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Target Cohort:</span>
                    <span className="text-slate-700">{req.grade}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-100">
                    <span className="text-slate-500">Supporting Affidavit:</span>
                    <span className="text-stitch-gold-700 font-semibold truncate max-w-[200px]">{req.supportingDocumentName}</span>
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <Button
                    size="sm"
                    onClick={() => setSelectedRequestForReview(req)}
                    className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-4"
                  >
                    Inspect & Decide
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Verified Registry History */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Audited Custodianship Verification History (IC-03)</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Parent Name</th>
                <th className="py-2.5 px-3">National ID</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Permanent Code</th>
                <th className="py-2.5 px-3">Relationship</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Verified By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {processedRequests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-semibold text-slate-800">{req.parentName}</td>
                  <td className="py-3 px-3 font-mono text-slate-600">{req.parentNationalId}</td>
                  <td className="py-3 px-3 text-slate-900 font-medium">{req.studentName}</td>
                  <td className="py-3 px-3 font-mono text-stitch-primary font-bold">{req.studentCode}</td>
                  <td className="py-3 px-3 text-slate-700">{req.relationshipType}</td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {req.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-500">{req.verifiedBy || 'Registrar'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Inspection Modal */}
      {selectedRequestForReview && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <FileText className="w-5 h-5 text-stitch-primary" />
                <span>Legal Document Inspection & Gate Clearance</span>
              </h3>
              <button
                onClick={() => setSelectedRequestForReview(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                <div><strong>Parent / Applicant:</strong> {selectedRequestForReview.parentName}</div>
                <div><strong>National Kebele ID:</strong> {selectedRequestForReview.parentNationalId}</div>
                <div><strong>Contact Phone:</strong> {selectedRequestForReview.parentPhone}</div>
                <div><strong>Student Ward:</strong> {selectedRequestForReview.studentName} ({selectedRequestForReview.studentCode})</div>
                <div><strong>Affidavit File:</strong> <span className="font-mono text-stitch-gold-700">{selectedRequestForReview.supportingDocumentName}</span></div>
              </div>

              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900 leading-relaxed">
                <strong className="block mb-1">IC-04 Security Gate Impact:</strong>
                Approving this relationship will grant the parent/guardian full authenticated access to {selectedRequestForReview.studentName}'s term report cards, live attendance, and financial invoices.
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Rejection Reason (Required if declining request)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Mismatched birth certificate or municipal seal absent..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-rose-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-between gap-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedRequestForReview(null)}
                className="text-xs"
              >
                Cancel
              </Button>
              <div className="flex gap-2">
                <Button
                  onClick={() => handleReject(selectedRequestForReview.id)}
                  disabled={!rejectReason.trim()}
                  className="bg-rose-600 hover:bg-rose-700 text-white text-xs px-3"
                >
                  Reject Request
                </Button>
                <Button
                  onClick={() => handleApprove(selectedRequestForReview.id)}
                  className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-4"
                >
                  Approve & Grant IC-04 Access
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
