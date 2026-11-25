'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  MessageSquare,
  FileText,
  CheckCircle,
  Clock,
  AlertCircle,
  ShieldCheck,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { AcademicRequestItem } from '@/lib/registrar-data';

export default function RegistrarRequestsPage() {
  const { academicRequests, processAcademicRequest } = useRegistrarStore();

  const [selectedRequest, setSelectedRequest] = useState<AcademicRequestItem | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const handleAction = (ticketNumber: string, status: 'Approved' | 'Completed' | 'Rejected') => {
    processAcademicRequest(ticketNumber, status, resolutionNotes || undefined);
    setFeedbackNotice(`Request ${ticketNumber} updated to ${status}. Notification issued.`);
    setSelectedRequest(null);
    setResolutionNotes('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <MessageSquare className="w-4 h-4" />
            <span>Document & Certificate Service Requests · WF-17</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Academic & Document Requests Docket
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Processing official leaving certificates, foreign embassy verification letters, and medical absence clearances
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Issuance of authenticated academic credentials and certification letters under the institutional seal."
      />

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Requests Table */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
          <FileText className="w-4 h-4 text-stitch-gold-700" />
          <span>Active Requests Docket ({academicRequests.length})</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Ticket #</th>
                <th className="py-2.5 px-3">Student Name</th>
                <th className="py-2.5 px-3">Class</th>
                <th className="py-2.5 px-3">Request Type</th>
                <th className="py-2.5 px-3">Urgency</th>
                <th className="py-2.5 px-3">Submission Date</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {academicRequests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {req.ticketNumber}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-900">{req.studentName}</td>
                  <td className="py-3 px-3 text-slate-700">{req.grade}</td>
                  <td className="py-3 px-3 font-medium text-slate-800">{req.requestType}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        req.urgency === 'URGENT'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {req.urgency}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-500">{req.submittedDate}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        req.status === 'Completed'
                          ? 'bg-emerald-50 text-emerald-700'
                          : req.status === 'Under Review'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {req.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <Button
                      size="sm"
                      onClick={() => setSelectedRequest(req)}
                      className="bg-stitch-primary text-white text-[11px] px-3 py-1 rounded"
                    >
                      Review
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Review Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                Process Request: {selectedRequest.ticketNumber}
              </h3>
              <button
                onClick={() => setSelectedRequest(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                <div>Candidate: <strong>{selectedRequest.studentName}</strong> ({selectedRequest.studentCode})</div>
                <div>Service: <strong>{selectedRequest.requestType}</strong></div>
                <div>Urgency: <span className="font-bold text-amber-700">{selectedRequest.urgency}</span></div>
                {selectedRequest.notes && (
                  <div className="pt-1 border-t border-slate-200 text-slate-600">
                    Existing Notes: {selectedRequest.notes}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Registrar Resolution Notes / Tracking Code
                </label>
                <textarea
                  rows={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="e.g. Official verification letter dispatched with holographic seal #MAF-DOC-041..."
                  className="w-full p-3 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-between gap-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedRequest(null)}
                className="text-xs"
              >
                Cancel
              </Button>
              <div className="flex gap-2">
                <Button
                  onClick={() => handleAction(selectedRequest.ticketNumber, 'Rejected')}
                  className="bg-rose-600 hover:bg-rose-700 text-white text-xs px-3"
                >
                  Reject
                </Button>
                <Button
                  onClick={() => handleAction(selectedRequest.ticketNumber, 'Completed')}
                  className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-4"
                >
                  Approve & Issue Certificate
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
