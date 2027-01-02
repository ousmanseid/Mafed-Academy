'use client';

import React from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import { AlertTriangle, Landmark } from 'lucide-react';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { DirectorDecisions, EnrollmentByGrade, IncomeByMonth, SchoolBand } from '@/components/dashboards/director-desk';
import { WhenReady } from '@/components/dashboards/parts';

export default function SchoolDirectorOverviewPage() {
  const { overview, loading, error } = useDirectorStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={Landmark}
        accent="bronze"
      />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <WhenReady ready={Boolean(overview) || !loading}>
      <SchoolBand overview={overview} loading={loading} />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <DirectorDecisions overview={overview} loading={loading} />
        <div className="grid min-w-0 gap-5">
          <EnrollmentByGrade overview={overview} loading={loading} />
          <IncomeByMonth />
        </div>
      </div>
      </WhenReady>
    </div>
  );
}
