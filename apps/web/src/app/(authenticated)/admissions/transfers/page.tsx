'use client';

import React, { useState } from 'react';
import { useAdmissionsStore } from '@/lib/use-admissions-store';
import {
  GraduationCap,
  Building,
  CheckCircle2,
  AlertTriangle,
  FileText,
  ShieldCheck,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function AdmissionsTransfersPage() {
  const { transfers, verifyTransferClearance } = useAdmissionsStore();
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleVerify = (recordId: string) => {
    verifyTransferClearance(recordId, 'Clearance Verified');
    setFeedback(`Transfer ${recordId}: this action is not connected to a live service. No clearance was recorded.`);
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleDisciplinaryHold = (recordId: string) => {
    verifyTransferClearance(recordId, 'Disciplinary Hold');
    setFeedback(`Transfer ${recordId}: this action is not connected to a live service. No hold was recorded.`);
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Transfer Governance · WF-02 / UC-10 / BR-010
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Transfer Admissions & Prior School Clearance
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Validate inter-school transfer clearance letters, conduct certificates, and MoE transfer verification codes.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Transfer Rule Policy (BR-010) */}
      <Card className="p-5 bg-gradient-to-r from-emerald-50 to-blue-50/60 border border-emerald-200/80 rounded-3xl text-xs text-slate-800 space-y-2">
        <div className="flex items-center gap-2 font-bold text-[#0C3B2E]">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <span>Statutory Transfer Rule (BR-010 / TC-016)</span>
        </div>
        <p className="text-slate-600 leading-relaxed text-[11px]">
          Under rule BR-010, transfer applicants for Grades 10–12 cannot be matriculated without an authentic,
          verified <code>transfer_record</code> signed by the originating accredited institution and bearing an
          Addis Ababa Education Bureau MoE verification serial.
        </p>
      </Card>

      {/* Transfer Records Grid */}
      <div className="space-y-4">
        {transfers.map((tr) => (
          <Card
            key={tr.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded">
                    {tr.transferRecordRef}
                  </span>
                  <span className="text-xs font-bold text-slate-900">{tr.applicantName}</span>
                  <span className="text-[11px] font-mono text-slate-500">
                    ({tr.applicationNumber})
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      tr.status === 'Clearance Verified'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : tr.status === 'Disciplinary Hold'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {tr.status}
                  </span>
                </div>

                <div className="text-xs text-slate-600 pt-1 flex items-center gap-2">
                  <Building className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    Originating School: <strong>{tr.priorSchoolName}</strong> ({tr.priorGrade}) →{' '}
                    Target: <strong>{tr.intendedGrade}</strong>
                  </span>
                </div>
              </div>

              {tr.status !== 'Clearance Verified' && (
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => handleVerify(tr.id)}
                    className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl px-3.5 py-1.5"
                  >
                    Clear & Verify
                  </Button>
                  <Button
                    onClick={() => handleDisciplinaryHold(tr.id)}
                    variant="outline"
                    className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold rounded-xl px-3.5 py-1.5"
                  >
                    Disciplinary Hold
                  </Button>
                </div>
              )}
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">Official Transcript:</span>
                <span className="font-semibold text-slate-800">
                  {tr.officialTranscriptAttached ? 'Attached & Signed' : 'Missing'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Conduct Clearance:</span>
                <span className="font-semibold text-slate-800">
                  {tr.conductClearanceAttached ? 'Prior school conduct cleared' : 'Pending Prior School Confirmation'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">MoE Transfer Serial:</span>
                <span className="font-mono text-emerald-800 font-bold">
                  {tr.moeTransferVerificationCode}
                </span>
              </div>
            </div>

            {tr.verifiedByOfficer && (
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
                <span>Verified by Admissions Officer: <strong>{tr.verifiedByOfficer}</strong></span>
                <span>Date: {tr.verifiedDate}</span>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
