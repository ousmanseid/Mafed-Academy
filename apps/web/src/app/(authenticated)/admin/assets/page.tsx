'use client';

import React from 'react';
import { Info } from 'lucide-react';
import { Card } from '@/components/ui/card';

/**
 * Asset custody is not available to the Administrator role yet: the only asset register in the
 * backend is the IT hardware register (GET/POST /itsupport/hardware), which is restricted to IT
 * Support (ACT-14) and Super Admin (ACT-01), and there is no issuance / return workflow. This page
 * therefore explains the situation instead of simulating issuance records in the browser.
 */
export default function AssetIssuancePage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Equipment Register</h1>
      </div>

      <Card className="p-6 bg-white border-stitch-border flex items-start gap-3 text-xs text-slate-600">
        <Info className="w-5 h-5 text-stitch-gold shrink-0" />
        <div className="space-y-1">
          <p className="font-bold text-slate-900">Asset issuance is not available yet</p>
          <p>Computer hardware is recorded by IT Support.</p>
        </div>
      </Card>
    </div>
  );
}
