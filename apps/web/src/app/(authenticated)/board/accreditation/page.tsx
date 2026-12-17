'use client';

import React from 'react';
import Link from 'next/link';
import {
  Shield,
  ArrowLeft,
  CheckCircle,
  FileCheck,
  Building,
  Award,
  Calendar,
  AlertCircle,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ACCREDITATION_STANDING } from '@/lib/board-data';
import { useBoardStore } from '@/lib/use-board-store';

export default function BoardAccreditationPage() {
  const { exportBoardPack, feedbackNotice, feedbackIsError, setFeedbackNotice } = useBoardStore();
  const acc = ACCREDITATION_STANDING;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>Accreditation & Standards</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Ministry of Education Accreditation & Regulatory Standing
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Ministry of Education institutional licensure and statutory condition audit — awaiting live standing data
          </p>
        </div>

        <button
          type="button"
          onClick={() => void exportBoardPack()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start md:self-center"
        >
          <Download className="w-4 h-4 text-stitch-gold" />
          <span>Generate Board Pack</span>
        </button>
      </div>

      {feedbackNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            feedbackIsError ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedbackNotice}</span>
          <button onClick={() => setFeedbackNotice(null)} className="font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Primary Licensure Banner */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-slate-100 gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#07102E] border-2 border-stitch-gold text-stitch-gold flex items-center justify-center font-bold text-2xl shadow-md">
              MoE
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-extrabold text-slate-900">{acc.regulatoryBody}</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                  {acc.standing}
                </span>
              </div>
              <p className="font-mono text-xs text-slate-500 mt-1">Official Licensure Ref: {acc.licenseNumber}</p>
            </div>
          </div>

          <div className="text-left md:text-right text-xs space-y-0.5">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Chief Regulatory Inspector:</span>
            <span className="font-bold text-slate-800">{acc.inspectionLeadOfficer}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mt-6 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Last Statutory Inspection</span>
            <span className="font-mono font-bold text-slate-900">{acc.lastInspectionDate}</span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Next Quadrennial Renewal</span>
            <span className="font-mono font-bold text-emerald-700">{acc.nextRenewalDate}</span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-slate-400 text-[10px] uppercase font-bold block mb-1">Accreditation Tier</span>
            <span className="font-bold text-slate-900">Awaiting live accreditation data</span>
          </div>
        </div>
      </Card>

      {/* Statutory Conditions Checklist */}
      <Card className="p-6 bg-white border-stitch-border space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <FileCheck className="w-4 h-4 text-stitch-gold-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Statutory Conditions & Compliance Record
          </h3>
        </div>

        <div className="space-y-2.5">
          {acc.statutoryConditions.map((cond, idx) => (
            <div key={idx} className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold text-slate-800">Condition #{idx + 1}: Verification pending</span>
                <p className="text-slate-600 leading-relaxed">{cond}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
