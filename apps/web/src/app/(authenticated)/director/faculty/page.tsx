'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export default function DirectorFacultyPage() {
  const [overview, setOverview] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch('/api/v1/director/overview', { credentials: 'include' });
      const data = await res.json().catch(() => null);
      if (res.ok && data) setOverview(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeSync(['academics', 'registrar'], () => void loadData(true));

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Faculty Governance &amp; Staffing Overview · ACT-03
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Instructional Faculty &amp; Staffing Telemetry (Read-Only)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Live staffing counts aggregated from active employment contracts and teaching assignments in PostgreSQL.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => void loadData(false)} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Active Teaching Faculty
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">
            {overview?.staffing?.teachersCount ?? 0} Teachers
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Live ACT-08 Role Assignments
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Active Institutional Employees
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">
            {overview?.staffing?.totalEmployees ?? 0} Staff
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            Human Resources Master Registry
          </span>
        </Card>

        <Card className="p-5 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Active Employment Contracts
          </span>
          <p className="text-2xl font-black text-slate-900 mt-2 font-serif">
            {overview?.staffing?.activeContractsCount ?? 0} Contracts
          </p>
          <span className="text-[11px] text-emerald-700 mt-1 inline-block font-semibold">
            Verified in PostgreSQL
          </span>
        </Card>
      </div>

      <Card className="p-6 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-700 flex items-center gap-3">
        <ShieldCheck className="w-5 h-5 text-[#0C3B2E] shrink-0" />
        <span>
          Detailed employee onboarding, contracts, and leave modifications are managed in the HR Officer workspace (`/hr`). The Director retains executive read-only oversight here.
        </span>
      </Card>
    </div>
  );
}
