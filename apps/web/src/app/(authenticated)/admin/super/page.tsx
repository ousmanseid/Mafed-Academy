'use client';

import React from 'react';
import { Shield, RefreshCw } from 'lucide-react';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { SuperAdminKpiGrid } from '@/components/consoles/super-admin/kpi-grid';
import { SuperAdminActivityCharts } from '@/components/consoles/super-admin/activity-charts';
import { SuperAdminSystemHealthPanel } from '@/components/consoles/super-admin/system-health-panel';
import { SuperAdminAuditLogViewer } from '@/components/consoles/super-admin/audit-log-viewer';
import { ActorCode } from '@mafed/shared';

export default function SuperAdminConsolePage() {
  const [refreshKey, setRefreshKey] = React.useState(0);

  const handleRefresh = () => {
    setRefreshKey((prev) => prev + 1);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Page Title & Status Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Shield className="w-4 h-4" />
            <span>Institutional Security & Infrastructure · ACT-01</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Super Administrator Console
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time infrastructure telemetry, identity management, and cryptographic audit monitoring
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-stitch-border text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5 text-stitch-gold-700" />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {/* Pinned Privilege Banner (UP-2 & BR-030) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_01}
        customNotice="Super Administrator Mode: Technical control only. Academic, finance and HR records stay with school officers (BR-030). All database operations are cryptographically audited."
      />

      {/* Executive KPI Stat Cards */}
      <SuperAdminKpiGrid key={`kpi-${refreshKey}`} />

      {/* Sign-in Activity Graph & Account Distribution Donut */}
      <SuperAdminActivityCharts key={`charts-${refreshKey}`} />

      {/* System Health, Active Lockouts (SC-02), and Encrypted Backups */}
      <SuperAdminSystemHealthPanel key={`health-${refreshKey}`} />

      {/* Immutable Forensic Audit Trail (SC-21, SC-29) */}
      <SuperAdminAuditLogViewer key={`audit-${refreshKey}`} />
    </div>
  );
}
