'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, Info } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useBoardStore } from '@/lib/use-board-store';

function etb(value: number | undefined): string {
  return value === undefined ? '—' : `ETB ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function BoardFiduciaryPage() {
  const { fiduciary, exportBoardPack, feedbackNotice, feedbackIsError, setFeedbackNotice, loadError, isLoaded } =
    useBoardStore();

  const current = fiduciary[0];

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
            <span>Fiduciary Oversight</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Fee Billing & Collection Position</h1>
          <p className="text-xs text-slate-500 mt-1">
            Invoiced, collected and outstanding student fees{current?.label ? ` · ${current.label}` : ''}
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

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">{loadError}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Invoiced</span>
          <div className="text-2xl font-black text-slate-900 mt-2">{etb(current?.totalInvoicedEtb)}</div>
          <div className="mt-2 text-[11px] text-slate-500">Student fee invoices issued</div>
        </Card>
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Collected</span>
          <div className="text-2xl font-black text-emerald-700 mt-2">{etb(current?.totalCollectedEtb)}</div>
          <div className="mt-2 text-[11px] text-slate-500">Confirmed payments received</div>
        </Card>
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Outstanding</span>
          <div className="text-2xl font-black text-amber-700 mt-2">{etb(current?.totalOutstandingEtb)}</div>
          <div className="mt-2 text-[11px] text-slate-500">Invoiced but not yet collected</div>
        </Card>
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Collection Rate</span>
          <div className="text-2xl font-black text-stitch-gold-700 mt-2">
            {current ? `${current.collectionRatePercent}%` : '—'}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">Collected ÷ invoiced</div>
        </Card>
      </div>

      {isLoaded && !current && !loadError && (
        <Card className="p-5 bg-white border-stitch-border text-xs text-slate-500">No finance figures are available yet.</Card>
      )}

      <Card className="p-5 bg-stitch-surface border border-stitch-border flex items-start gap-3 text-xs text-slate-600">
        <Info className="w-4 h-4 text-stitch-gold shrink-0 mt-0.5" />
        <p>
          These are the only finance figures the system computes for the board. Payroll, operating expenses, bank and
          mobile-money balances, reserves and audit opinions are not recorded in the system and are therefore not shown.
        </p>
      </Card>
    </div>
  );
}
