'use client';

import React from 'react';
import Link from 'next/link';
import {
  Wifi,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  RotateCcw,
  Activity,
  Globe,
  Radio,
  Layers,
  Shield,
  Zap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useItSupportStore } from '@/lib/use-itsupport-store';

export default function CampusNetworkPage() {
  const { accessPoints, restartAccessPoint, feedbackMessage, setFeedbackMessage } = useItSupportStore();

  const totalClients = accessPoints.reduce((acc, ap) => acc + ap.connectedClients, 0);
  const totalThroughput = accessPoints.reduce((acc, ap) => acc + ap.bandwidthUtilizationMbps, 0).toFixed(1);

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
            <span>Campus Network NOC</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Campus Network & Wireless Connectivity Controller
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Ethio Telecom dedicated fiber gateway, 4G failover, and UniFi Enterprise Wi-Fi mesh telemetry
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-emerald-600" />
            <span>{totalClients} Wireless Clients Active</span>
          </span>
        </div>
      </div>

      {feedbackMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedbackMessage}</span>
          <button onClick={() => setFeedbackMessage(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Gateway Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Primary WAN Uplink</span>
            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">ONLINE</span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-slate-900">48 Mbps</div>
            <p className="text-xs text-slate-500 mt-0.5">Ethio Telecom Dedicated Metro-Ethernet Fiber</p>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Gateway: 197.156.104.1</span>
            <span className="font-mono text-emerald-600 font-bold">22 ms RTT</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Redundant WAN Failover</span>
            <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">STANDBY</span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-slate-900">4G LTE-A</div>
            <p className="text-xs text-slate-500 mt-0.5">Automated BGP Failover Router (Cisco ISR 1100)</p>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Failover Latency: &lt; 3 Sec</span>
            <span className="text-slate-400">Heartbeat: OK</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Aggregated Wi-Fi Load</span>
            <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">5 APs</span>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-slate-900">{totalThroughput} Mbps</div>
            <p className="text-xs text-slate-500 mt-0.5">Combined Campus Throughput across Blocks A–D</p>
          </div>
          <div className="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Controller: UniFi OS v3.2.12</span>
            <span className="text-purple-600 font-bold">{totalClients} Endpoints</span>
          </div>
        </Card>
      </div>

      {/* Access Points Grid */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Campus Wireless Access Points & Mesh Topology
            </h3>
          </div>
          <span className="text-xs text-slate-500">IEEE 802.11ax (Wi-Fi 6) Enterprise Fleet</span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {accessPoints.map((ap) => (
            <div key={ap.apId} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                    {ap.apId}
                  </span>
                  <h4 className="font-bold text-slate-900 text-sm">{ap.name}</h4>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                    {ap.status}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-50 text-slate-600 text-[10px] font-mono border border-slate-200">
                    {ap.channel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-slate-500 pt-1">
                  <span>Zone: <strong className="text-slate-700">{ap.buildingZone}</strong></span>
                  <span>•</span>
                  <span>IP: <strong className="font-mono text-slate-700">{ap.ipAddress}</strong></span>
                  <span>•</span>
                  <span>Clients: <strong className="text-stitch-primary font-bold">{ap.connectedClients} devices</strong></span>
                  <span>•</span>
                  <span>Signal Quality: <strong className="text-emerald-700">{ap.signalQualityPercent}%</strong></span>
                  <span>•</span>
                  <span>Throughput: <strong className="text-slate-800 font-mono">{ap.bandwidthUtilizationMbps} Mbps</strong></span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => restartAccessPoint(ap.apId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span>Soft Reboot</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
