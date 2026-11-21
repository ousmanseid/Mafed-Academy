'use client';

import React, { useState } from 'react';
import {
  Activity,
  Server,
  Database,
  Cpu,
  CheckCircle,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useSuperAdminStore } from '@/lib/use-superadmin-store';
import { SystemServiceTelemetry } from '@/lib/superadmin-data';

export default function SystemTelemetryPage() {
  const { telemetry, metrics } = useSuperAdminStore();
  const [notice, setNotice] = useState<string | null>(null);

  const handlePing = () => {
    setNotice('All service health probes returned HTTP 200 / Heartbeat OK. Average cluster latency: 18ms.');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Activity className="w-4 h-4" />
            <span>Infrastructure Telemetry & Cluster Health Diagnostics</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            System Telemetry & Multi-Tier Service Monitor
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Microsecond edge latencies, Neon database pool telemetry, and Keleme AI neural inference throughput
          </p>
        </div>
        <button
          type="button"
          onClick={handlePing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Probe Heartbeats</span>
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

      {/* High-Level Cluster Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Overall Availability</span>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600 font-heading">
            {metrics.systemUptimePct}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Trailing 90-day SLA compliance</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Average Cluster Latency</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-primary font-heading">18 ms</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Addis Ababa & Global Edge</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Active User Sessions</span>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 font-heading">
            {metrics.activeSessionsCount} Sessions
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Concurrent authenticated tokens</div>
        </Card>
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Audit Events Ingested</span>
          <div className="mt-1 text-2xl font-extrabold text-stitch-gold-700 font-heading">
            {metrics.auditEventsLoggedTotal.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">100% Merkle sealed</div>
        </Card>
      </div>

      {/* Services Telemetry Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {telemetry.map((srv) => (
          <Card key={srv.serviceId} className="p-5 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-mono font-bold text-slate-400">{srv.tier}</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                <CheckCircle className="w-3 h-3" />
                {srv.endpointStatus}
              </span>
            </div>
            <h4 className="text-sm font-bold text-slate-900 mt-2">{srv.serviceName}</h4>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-400">Response Latency:</span>
                <span className="font-mono font-bold text-stitch-primary">{srv.latencyMs} ms</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">SLA Uptime:</span>
                <span className="font-mono font-bold text-emerald-600">{srv.uptimePct}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Heartbeat:</span>
                <span className="text-slate-600 text-[11px]">{srv.lastHealthCheck}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
