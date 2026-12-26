'use client';

import React, { useState } from 'react';
import {
  CheckCircle,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import { toast } from '@/lib/toast';
import { smsStateLabel } from '@/lib/sms-status';

export default function SystemTelemetryPage() {
  const { telemetry, refresh } = useSuperAdminStore();
  const [probing, setProbing] = useState(false);

  const handlePing = async () => {
    setProbing(true);
    try {
      await refresh(true);
      toast.success('Status refreshed.');
    } finally {
      setProbing(false);
    }
  };

  const serviceCards = [
    {
      serviceId: 'postgres',
      tier: 'DATA TIER',
      serviceName: 'Database',
      healthy: Boolean(telemetry?.databaseConnected),
      detail: `${telemetry?.counts.users ?? 0} users · ${telemetry?.counts.students ?? 0} students`,
    },
    {
      serviceId: 'audit-trigger',
      tier: 'COMPLIANCE',
      serviceName: 'Activity history protection',
      healthy: Boolean(telemetry?.immutableAuditTriggerActive),
      detail: `${telemetry?.counts.auditLogs ?? 0} entries`,
    },
    {
      serviceId: 'smtp',
      tier: 'MESSAGING',
      serviceName: 'Email sending',
      healthy: Boolean(telemetry?.mailerConfigured),
      detail: telemetry?.mailerConfigured ? 'Email account configured' : 'Email account not configured',
    },
    {
      serviceId: 'sms',
      tier: 'MESSAGING',
      serviceName: 'SMS',
      healthy: telemetry?.smsState === 'ON',
      detail: smsStateLabel(telemetry?.smsState),
    },
    {
      serviceId: 'keleme',
      tier: 'AI COPILOT',
      serviceName: 'Keleme AI',
      healthy: Boolean(telemetry?.kelemeAiConfigured),
      detail: telemetry?.kelemeStatus?.detail
        ? telemetry.kelemeStatus.detail
        : telemetry?.kelemeAiConfigured
          ? 'Connected'
          : 'Not set up',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            System health
          </h1>
        </div>
        <button
          type="button"
          disabled={probing}
          onClick={handlePing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${probing ? 'animate-spin' : ''}`} />
          <span>{probing ? 'Checking...' : 'Check now'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Database Status</span>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 font-heading">
            {telemetry?.databaseConnected ? 'Connected' : 'Pending'}
          </div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Queued notifications</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-primary font-heading">
            {telemetry?.counts.pendingOutboxEvents ?? 0}
          </div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Active sessions</span>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 font-heading">
            {telemetry?.counts.activeSessions ?? 0}
          </div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Audit entries</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-gold-700 font-heading">
            {(telemetry?.counts.auditLogs ?? 0).toLocaleString()}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {serviceCards.map((srv) => (
          <Card key={srv.serviceId} className="p-5 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${srv.healthy ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                  }`}
              >
                {srv.healthy ? <CheckCircle className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                {srv.healthy ? 'Working' : 'Not set up'}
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
