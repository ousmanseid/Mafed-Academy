'use client';

import React from 'react';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { Server, Database, Activity, RefreshCw, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function ItSupportTelemetryPage() {
  const { telemetry, loading, error, refresh } = useItSupportStore();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Live Health Probes · MOD-16 / SC-32
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            System Telemetry &amp; Readiness Diagnostics
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Real-time database connectivity, Node.js runtime memory, outbox queue backlog, and SMTP channel configuration.
          </p>
        </div>

        <Button onClick={() => void refresh(true)} variant="outline" className="rounded-xl text-xs font-bold cursor-pointer">
          <RefreshCw className="w-4 h-4 mr-1.5 text-[#0B1843]" />
          Refresh Probes
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !telemetry ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0B1843]" />
          <span>Polling SystemHealthService readiness probes...</span>
        </Card>
      ) : telemetry ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#0B1843]" /> Readiness Status
              </p>
              <p className="text-2xl font-serif font-black text-[#0B1843] mt-1 uppercase">
                {telemetry.readiness?.status || 'UNKNOWN'}
              </p>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[#0B1843]" /> Heap Memory Used
              </p>
              <p className="text-2xl font-serif font-black text-slate-900 mt-1">
                {telemetry.runtime.heapUsedMb} MB
              </p>
              <span className="text-[11px] text-slate-500">RSS {telemetry.runtime.rssMb} MB</span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#B07D4F]" /> Outbox Queue
              </p>
              <p className="text-2xl font-serif font-black text-slate-900 mt-1">
                {telemetry.database.outboxPendingCount} Pending
              </p>
              <span className="text-[11px] text-slate-500">
                {telemetry.database.outboxDeadLetterCount} dead-letter event(s)
              </span>
            </Card>
            <Card className="p-5 bg-white border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">SMTP Dispatch</p>
              <p className="text-2xl font-serif font-black text-slate-900 mt-1">
                {telemetry.database.smtpConfigured ? 'Configured' : 'Unconfigured'}
              </p>
              <span className="text-[11px] text-slate-500">
                {telemetry.database.activeSessionsCount} active session(s)
              </span>
            </Card>
          </div>

          <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-2 text-xs">
            <h2 className="text-base font-bold text-slate-900">Runtime &amp; Audit Ledger Summary</h2>
            <p className="text-slate-600">
              Runtime: <strong>{telemetry.runtime.nodeVersion}</strong> · Process Uptime:{' '}
              <strong>{telemetry.runtime.uptimeSeconds}s</strong>
            </p>
            <p className="text-slate-600">
              Immutable Audit Log Rows: <strong>{telemetry.database.totalAuditLogsCount}</strong> · Last Probe:{' '}
              {new Date(telemetry.collectedAt).toLocaleString()}
            </p>
          </Card>
        </>
      ) : null}
    </div>
  );
}
