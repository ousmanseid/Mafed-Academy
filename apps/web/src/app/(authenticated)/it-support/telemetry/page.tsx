'use client';

import React from 'react';
import Link from 'next/link';
import {
  Server,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Activity,
  Zap,
  Thermometer,
  ShieldCheck,
  Cpu,
  Clock,
  HardDrive,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function InfrastructureTelemetryPage() {
  const telemetryNodes = [
    {
      name: 'Campus Core Gateway Router (Cisco ISR 1100)',
      ip: '10.0.1.1',
      role: 'Border Gateway & WAN NAT',
      uptime: '184 Days, 12 Hours',
      latencyMs: 0.4,
      cpuUsagePercent: 14,
      ramUsagePercent: 32,
      status: 'HEALTHY',
    },
    {
      name: 'Internal DNS / DHCP Server (Pi-hole HA Pair)',
      ip: '10.0.1.2 / 10.0.1.3',
      role: 'Local Domain Resolution & Malware Sinkhole',
      uptime: '92 Days, 4 Hours',
      latencyMs: 0.8,
      cpuUsagePercent: 6,
      ramUsagePercent: 22,
      status: 'HEALTHY',
    },
    {
      name: 'Campus Print Spooler & Accounting Service',
      ip: '10.0.1.8',
      role: 'CUPS Centralized Print Dispatch',
      uptime: '45 Days, 18 Hours',
      latencyMs: 1.2,
      cpuUsagePercent: 8,
      ramUsagePercent: 28,
      status: 'HEALTHY',
    },
    {
      name: 'NOC Surveillance & Environmental Monitor',
      ip: '10.0.1.9',
      role: 'Rack Temperature & Door Sensors',
      uptime: '210 Days, 02 Hours',
      latencyMs: 1.5,
      cpuUsagePercent: 4,
      ramUsagePercent: 18,
      status: 'HEALTHY',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/it-support" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>IT Support Workspace</span>
            </Link>
            <span>/</span>
            <span>Hardware Health Monitoring</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Campus Node & Infrastructure Telemetry
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time power supply telemetry, rack ambient temperature, internal DNS query latencies, and gateway uptime
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-emerald-600" />
            <span>Campus LAN: 99.98% Uptime</span>
          </span>
        </div>
      </div>

      {/* Environmental & Power Telemetry */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Rack Ambient Climate</span>
            <Thermometer className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2">19.4 °C</div>
          <p className="text-xs text-slate-500 mt-1">NOC Server Room HVAC: Dual Inverter Active</p>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Humidity: 48% RH</span>
            <span className="text-emerald-600 font-bold">Optimal Range</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">APC Smart-UPS Battery</span>
            <Zap className="w-4 h-4 text-stitch-gold-700" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2">100% Charge</div>
          <p className="text-xs text-slate-500 mt-1">Estimated Runtime: 4 Hours 15 Mins</p>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Load: 28% (640 Watts)</span>
            <span className="text-emerald-600 font-bold">Grid Normal</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">DNS Query Latency</span>
            <Clock className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-2">0.8 ms</div>
          <p className="text-xs text-slate-500 mt-1">2,840 queries/min cached locally</p>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Sinkhole Blocks: 18.4%</span>
            <span className="text-sky-600 font-bold">Pi-hole Active</span>
          </div>
        </Card>
      </div>

      {/* Nodes Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Campus Server Nodes & Infrastructure Appliances
            </h3>
          </div>
          <span className="text-xs text-slate-500">Continuous SNMP v3 Polling</span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {telemetryNodes.map((n) => (
            <div key={n.ip} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-bold text-slate-900 text-sm">{n.name}</h4>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                    {n.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-slate-500 pt-1">
                  <span>Role: <strong className="text-slate-700">{n.role}</strong></span>
                  <span>•</span>
                  <span>IP: <strong className="font-mono text-slate-700">{n.ip}</strong></span>
                  <span>•</span>
                  <span>Uptime: <strong className="text-slate-700">{n.uptime}</strong></span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs">
                <div className="text-right">
                  <div className="font-bold text-slate-700">CPU {n.cpuUsagePercent}% · RAM {n.ramUsagePercent}%</div>
                  <div className="text-[11px] text-emerald-600 font-mono font-bold">{n.latencyMs} ms ping</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
