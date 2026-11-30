'use client';

import React, { useState } from 'react';
import {
  Activity,
  CheckCircle,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';

export default function SystemTelemetryPage() {
  const { telemetry, refresh } = useSuperAdminStore();
  const [notice, setNotice] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);

  const handlePing = async () => {
    setProbing(true);
    try {
      await refresh();
      setNotice('Live system telemetry refreshed from PostgreSQL and runtime providers.');
    } finally {
      setProbing(false);
    }
  };

  const serviceCards = [
    {
      serviceId: 'postgres',
      tier: 'DATA TIER',
      serviceName: 'PostgreSQL / Neon Primary Database',
      healthy: Boolean(telemetry?.databaseConnected),
      detail: `${telemetry?.counts.users ?? 0} users · ${telemetry?.counts.students ?? 0} students`,
    },
    {
      serviceId: 'audit-trigger',
      tier: 'COMPLIANCE',
      serviceName: 'Immutable Audit Trail Trigger (IC-14)',
      healthy: Boolean(telemetry?.immutableAuditTriggerActive),
      detail: `${telemetry?.counts.auditLogs ?? 0} audit log entries`,
    },
    {
      serviceId: 'smtp',
      tier: 'MESSAGING',
      serviceName: 'SMTP Transactional Mailer',
      healthy: Boolean(telemetry?.mailerConfigured),
      detail: telemetry?.mailerConfigured ? 'SMTP credentials active' : 'SMTP credentials unconfigured',
    },
    {
      serviceId: 'sms',
      tier: 'MESSAGING',
      serviceName: 'SMS Gateway Provider',
      healthy: Boolean(telemetry?.smsConfigured),
      detail: telemetry?.smsConfigured ? 'API key configured' : 'Awaiting SMS_API_KEY configuration',
    },
    {
      serviceId: 'keleme',
      tier: 'AI COPILOT',
      serviceName: 'Keleme AI Inference Endpoint',
      healthy: Boolean(telemetry?.kelemeAiConfigured),
      detail: telemetry?.kelemeStatus?.detail
        ? telemetry.kelemeStatus.detail
        : telemetry?.kelemeAiConfigured
          ? 'Provider endpoint connected'
          : 'Awaiting Keleme provider endpoint/API key',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Activity className="w-4 h-4" />
            <span>Infrastructure Telemetry &amp; Health Diagnostics</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            System Telemetry &amp; Live Service Monitor
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Live database connectivity, immutable audit trigger verification, and configured integration probes
          </p>
        </div>
        <button
          type="button"
          disabled={probing}
          onClick={handlePing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${probing ? 'animate-spin' : ''}`} />
          <span>{probing ? 'Probing...' : 'Probe Heartbeats'}</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Database Status</span>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 font-heading">
            {telemetry?.databaseConnected ? 'Connected' : 'Pending'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">PostgreSQL schema verified</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Pending Outbox Events</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-primary font-heading">
            {telemetry?.counts.pendingOutboxEvents ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Queued domain notifications</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Active User Sessions</span>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 font-heading">
            {telemetry?.counts.activeSessions ?? 0} Sessions
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Live PostgreSQL session tokens</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Audit Events Logged</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-gold-700 font-heading">
            {(telemetry?.counts.auditLogs ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Immutable AuditLog table count</div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {serviceCards.map((srv) => (
          <Card key={srv.serviceId} className="p-5 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-mono font-bold text-slate-400">{srv.tier}</span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  srv.healthy ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                }`}
              >
                {srv.healthy ? <CheckCircle className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                {srv.healthy ? 'OPERATIONAL' : 'UNCONFIGURED'}
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 mt-2">{srv.serviceName}</h4>
            <p className="text-xs text-slate-600 mt-2">{srv.detail}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
