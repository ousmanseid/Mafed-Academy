'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Building } from 'lucide-react';
import { Card } from '@/components/ui/card';

/**
 * Capital / strategic projects are not tracked by the SMIS backend yet (there is no project
 * or strategic-objective model or endpoint), so this console shows an honest empty state
 * instead of locally simulated progress.
 */
export default function BoardStrategicProjectsPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Link href="/board" className="hover:underline flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>School Board Executive Review</span>
          </Link>
          <span>/</span>
          <span>Capital Infrastructure</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Campus Capital Expansion & Strategic Infrastructure</h1>
        <p className="text-xs text-slate-500 mt-1">Capital projects, budgets and milestones overseen by the board</p>
      </div>

      <Card className="p-6 bg-white border-stitch-border flex items-start gap-3 text-xs text-slate-600">
        <Building className="w-5 h-5 text-stitch-gold shrink-0" />
        <div className="space-y-1">
          <p className="font-bold text-slate-900">No capital projects on record</p>
          <p>
            The system does not yet keep a register of capital projects or strategic objectives, so there are no budgets,
            expenditures or milestones to show. Board decisions about capital allocations can be recorded on the
            Resolutions page.
          </p>
          <Link href="/board/governance" className="inline-block mt-1 font-bold text-stitch-primary hover:underline">
            Open the decisions register →
          </Link>
        </div>
      </Card>
    </div>
  );
}
