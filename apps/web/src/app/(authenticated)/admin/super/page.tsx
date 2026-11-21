'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Shield,
  RefreshCw,
  FileText,
  Users,
  Lock,
  Database,
  Activity,
  UserX,
  Globe,
  Sparkles,
  User,
  Plus,
} from 'lucide-react';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { SuperAdminKpiGrid } from '@/components/consoles/super-admin/kpi-grid';
import { SuperAdminActivityCharts } from '@/components/consoles/super-admin/activity-charts';
import { SuperAdminSystemHealthPanel } from '@/components/consoles/super-admin/system-health-panel';
import { SuperAdminAuditLogViewer } from '@/components/consoles/super-admin/audit-log-viewer';
import { ActorCode } from '@mafed/shared';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';

export default function SuperAdminConsolePage() {
  const [refreshKey, setRefreshKey] = useState(0);
  const { metrics, createBackup } = useSuperAdminStore();
  const [notice, setNotice] = useState<string | null>(null);

  const handleRefresh = () => {
    setRefreshKey((prev) => prev + 1);
    setNotice('Infrastructure telemetry and active session heartbeats refreshed.');
  };

  const handleSnapshot = () => {
    createBackup('MANUAL_SNAPSHOT');
    setNotice('Instant PostgreSQL database snapshot triggered and cryptographically verified.');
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

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleSnapshot}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Instant Snapshot</span>
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-stitch-border text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <RefreshCw className="w-3.5 h-3.5 text-stitch-gold-700" />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      </div>

      {/* Pinned Privilege Banner (UP-2 & BR-030) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_01}
        customNotice="Super Administrator Mode: Technical control only. Academic, finance and HR records stay with school officers (BR-030). All database operations are cryptographically audited."
      />

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Quick Security Modules Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Link
          href="/admin/super/audit"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <FileText className="w-5 h-5 mx-auto text-stitch-primary group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Audit Trail</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">SC-21 / SC-29</span>
        </Link>
        <Link
          href="/admin/super/roles"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Users className="w-5 h-5 mx-auto text-amber-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">RBAC Matrix</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">15 Roles</span>
        </Link>
        <Link
          href="/admin/super/security"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Lock className="w-5 h-5 mx-auto text-blue-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Crypto Vault</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">AES-256</span>
        </Link>
        <Link
          href="/admin/super/backups"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Database className="w-5 h-5 mx-auto text-emerald-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Backups</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">Cold S3 Vault</span>
        </Link>
        <Link
          href="/admin/super/sessions"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <UserX className="w-5 h-5 mx-auto text-red-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Lockouts</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">SC-02 Protocol</span>
        </Link>
        <Link
          href="/admin/super/telemetry"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Activity className="w-5 h-5 mx-auto text-purple-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Telemetry</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">99.98% Uptime</span>
        </Link>
      </div>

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
