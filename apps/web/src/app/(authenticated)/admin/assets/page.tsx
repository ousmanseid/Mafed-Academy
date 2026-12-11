'use client';

import React from 'react';
import { CheckCircle, Info } from 'lucide-react';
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
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <CheckCircle className="w-4 h-4" />
          <span>MOD-12 · Institutional Asset Custody & Equipment Issuance</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Faculty Asset & Instructional Equipment Register</h1>
        <p className="text-xs text-slate-500 mt-1">Equipment issued to staff and its custody status</p>
      </div>

      <Card className="p-6 bg-white border-stitch-border flex items-start gap-3 text-xs text-slate-600">
        <Info className="w-5 h-5 text-stitch-gold shrink-0" />
        <div className="space-y-1">
          <p className="font-bold text-slate-900">Asset issuance is not available yet</p>
          <p>
            The system does not yet record equipment issued to staff, so assets cannot be issued or returned from this
            page. Computer hardware is registered by IT Support in the IT hardware register.
          </p>
        </div>
      </Card>
    </div>
  );
}
