'use client';

import React, { useState } from 'react';
import {
  FileText,
  Award,
  DollarSign,
  Download,
  CheckCircle,
  Building,
  Shield,
  ShieldAlert,
  Sparkles,
  User,
  Scale,
} from 'lucide-react';
import { readable } from '@/lib/display-text';
import { BoardDecisions, BoardFees, BoardStudents } from '@/components/dashboards/system-desks';
import { QuickLinks } from '@/components/dashboards/parts';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { useBoardStore } from '@/lib/use-board-store';

export default function SchoolBoardConsolePage() {
  const {
    fiduciary,
    benchmarks,
    resolutions,
    expulsions,
    isLoaded,
    accreditation,
    enrollment,
    feedbackNotice,
    feedbackIsError,
    setFeedbackNotice,
    exportBoardPack,
  } = useBoardStore();

  const [exportingPack, setExportingPack] = useState(false);

  const handleExportPack = async () => {
    if (exportingPack) return;
    setExportingPack(true);
    try {
      await exportBoardPack();
    } finally {
      setExportingPack(false);
    }
  };

  const currentFiduciary = fiduciary[0];
  const pendingExpulsionsCount = expulsions.filter((e) => e.boardDecision === 'PENDING_RATIFICATION').length;
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={Scale}
        accent="bronze"
        meta={currentFiduciary?.label ? <span>{currentFiduciary.label}</span> : undefined}
        actions={
          <button
            type="button"
            disabled={exportingPack}
            onClick={() => void handleExportPack()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs self-start sm:self-auto disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-stitch-gold" />
            <span>{exportingPack ? 'Generating...' : 'Generate Board Pack'}</span>
          </button>
        }
      />

      {feedbackNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between animate-in fade-in duration-200 ${
            feedbackIsError ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="font-bold hover:underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <BoardStudents enrollment={enrollment} loaded={isLoaded} />
        <BoardFees fees={currentFiduciary} loaded={isLoaded} />
      </div>

      <BoardDecisions decisions={resolutions} pendingExpulsions={pendingExpulsionsCount} loaded={isLoaded} />

      <dl className="grid grid-cols-1 gap-x-8 gap-y-3 border-y border-slate-200 py-4 text-sm sm:grid-cols-2">
        <div className="flex justify-between gap-4"><dt className="text-slate-600">{benchmarks[0]?.title || 'Average attendance'}</dt><dd className="font-bold text-slate-900">{benchmarks[0]?.currentValue || (isLoaded ? 'None recorded yet' : '…')}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-slate-600">Accreditation</dt><dd className="text-right font-bold text-slate-900">{accreditation.regulatoryBody ? `${readable(accreditation.standing)} · ${accreditation.regulatoryBody}` : isLoaded ? 'No record on file' : '…'}</dd></div>
      </dl>

      <QuickLinks
        links={[
          { label: 'Fee Billing & Collection', href: '/board/fiduciary', icon: DollarSign },
          { label: 'Academic Benchmarks', href: '/board/academics', icon: Award },
          { label: 'Resolutions & Minutes', href: '/board/governance', icon: FileText },
          { label: 'Policy Ratification', href: '/board/policies', icon: CheckCircle },
          { label: 'Expulsion Ratifications', href: '/board/expulsions', icon: ShieldAlert },
          { label: 'Capital Projects', href: '/board/strategic', icon: Building },
          { label: 'Accreditation Standing', href: '/board/accreditation', icon: Shield },
          { label: 'Keleme', href: '/board/keleme', icon: Sparkles },
          { label: 'Profile', href: '/profile', icon: User },
        ]}
      />
    </div>
  );
}
