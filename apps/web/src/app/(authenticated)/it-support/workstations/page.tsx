'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Monitor,
  Search,
  Filter,
  CheckCircle,
  Clock,
  AlertTriangle,
  RefreshCw,
  HardDrive,
  Cpu,
  Wifi,
  ArrowLeft,
  Server,
  Terminal,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { WorkstationStatus } from '@/lib/itsupport-data';

export default function WorkstationsInventoryPage() {
  const {
    workstations,
    pingWorkstation,
    toggleWorkstationStatus,
    feedbackMessage,
    setFeedbackMessage,
  } = useItSupportStore();

  const [locationFilter, setLocationFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredWorkstations = workstations.filter((w) => {
    if (locationFilter !== 'ALL' && !w.labLocation.toLowerCase().includes(locationFilter.toLowerCase())) return false;
    if (statusFilter !== 'ALL' && w.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        w.deviceName.toLowerCase().includes(q) ||
        w.assetTag.toLowerCase().includes(q) ||
        w.ipAddress.toLowerCase().includes(q) ||
        w.labLocation.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const onlineCount = workstations.filter((w) => w.status === 'ONLINE').length;
  const maintenanceCount = workstations.filter((w) => w.status === 'MAINTENANCE_REQUIRED').length;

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
            <span>Campus Hardware Fleet</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Computer Labs & Workstation Fleet Inventory
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Live telemetry, IP addressing, OS patch levels, and remote diagnostic ping across 88 campus computing terminals
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{onlineCount} Online</span>
          </span>
          {maintenanceCount > 0 && (
            <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>{maintenanceCount} Needs Maintenance</span>
            </span>
          )}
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

      {/* Filter Bar */}
      <Card className="p-4 bg-white border-stitch-border">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by device name, asset tag, IP, or room..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
            />
          </div>

          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Campus Locations</option>
            <option value="Lab 1">Computer Lab 1 (Block B)</option>
            <option value="Lab 2">Computer Lab 2 (Block B)</option>
            <option value="Library">Library OPAC Wing</option>
            <option value="SOC">IT Operations NOC</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ONLINE">Online & Accessible</option>
            <option value="MAINTENANCE_REQUIRED">Maintenance Required</option>
            <option value="OFFLINE">Offline / Inactive</option>
          </select>
        </div>
      </Card>

      {/* Workstation Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredWorkstations.map((w) => (
          <Card key={w.id} className="p-5 bg-white border-stitch-border flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Monitor className="w-5 h-5 text-stitch-gold-700" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{w.deviceName}</h3>
                    <span className="font-mono text-[10px] text-slate-400">{w.assetTag}</span>
                  </div>
                </div>

                <span
                  className={
                    w.status === 'ONLINE'
                      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1'
                      : w.status === 'MAINTENANCE_REQUIRED'
                      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1'
                      : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200'
                  }
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${w.status === 'ONLINE' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                  {w.status}
                </span>
              </div>

              <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Location:</span>
                  <span className="font-medium text-slate-800">{w.labLocation}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">IP Address:</span>
                  <span className="font-mono text-slate-700 font-bold">{w.ipAddress}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">MAC Address:</span>
                  <span className="font-mono text-slate-500 text-[11px]">{w.macAddress}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">OS Build:</span>
                  <span className="text-slate-700 text-[11px]">{w.osVersion}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Processor / RAM:</span>
                  <span className="text-slate-700 text-[11px]">{w.ramGb} GB · {w.cpuModel.split(' ')[0]} {w.cpuModel.split(' ')[1]}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Disk Free:</span>
                  <span className="text-slate-700 font-mono">{w.diskFreeGb} GB</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Last ICMP Ping:</span>
                  <span className="font-mono text-emerald-600 font-bold">{w.lastPingMs} ms</span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => pingWorkstation(w.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-bold transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ICMP Ping</span>
              </button>

              {w.status !== 'ONLINE' ? (
                <button
                  type="button"
                  onClick={() => toggleWorkstationStatus(w.id, 'ONLINE')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold transition-colors"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Mark Online</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => toggleWorkstationStatus(w.id, 'MAINTENANCE_REQUIRED')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50 text-xs font-bold transition-colors"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Set Maint.</span>
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
