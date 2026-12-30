'use client';

import React from 'react';
import Link from '@/components/ui/link';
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
            <span>Board</span>
          </Link>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Capital projects</h1>
      </div>

      <Card className="p-6 bg-white border-stitch-border flex items-start gap-3 text-xs text-slate-600">
        <Building className="w-5 h-5 text-stitch-gold shrink-0" />
        <div className="space-y-1">
          <p className="font-bold text-slate-900">No capital projects on record</p>
          <Link href="/board/governance" className="inline-block mt-1 font-bold text-stitch-primary hover:underline">
            Open the decisions register →
          </Link>
        </div>
      </Card>
    </div>
  );
}
