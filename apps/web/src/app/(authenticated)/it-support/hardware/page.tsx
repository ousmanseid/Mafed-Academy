'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Printer,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Wrench,
  Search,
  Filter,
  Monitor,
  Layers,
  Calendar,
  Building,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import { HardwarePeripheralItem } from '@/lib/itsupport-data';

export default function HardwarePeripheralsPage() {
  const { peripherals, updatePeripheralStatus, feedbackMessage, setFeedbackMessage } = useItSupportStore();

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredPeripherals = peripherals.filter((p) => {
    if (typeFilter !== 'ALL' && p.assetType !== typeFilter) return false;
    if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        p.model.toLowerCase().includes(q) ||
        p.assetId.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.serialNumber.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const operationalCount = peripherals.filter((p) => p.status === 'OPERATIONAL').length;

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
            <span>Campus Asset Registry</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Audio-Visual & Hardware Peripherals Fleet
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Interactive smart displays, high-lumen classroom projectors, PVC ID card embossers, and POS receipt printers
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            <span>{operationalCount} / {peripherals.length} Operational</span>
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

      {/* Filter Bar */}
      <Card className="p-4 bg-white border-stitch-border">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by model, asset tag, or room..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Hardware Types</option>
            <option value="SMART_BOARD">Smart Interactive Boards</option>
            <option value="PROJECTOR">Classroom Projectors</option>
            <option value="ID_CARD_PRINTER">Zebra ID Card Printers</option>
            <option value="THERMAL_PRINTER">POS Thermal Printers</option>
            <option value="NETWORK_SWITCH">Core Network Switches</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none"
          >
            <option value="ALL">All Maintenance Statuses</option>
            <option value="OPERATIONAL">Operational</option>
            <option value="NEEDS_CALIBRATION">Needs Calibration</option>
            <option value="UNDER_REPAIR">Under Repair / Servicing</option>
          </select>
        </div>
      </Card>

      {/* Peripherals List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredPeripherals.map((p) => (
          <Card key={p.assetId} className="p-5 bg-white border-stitch-border flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Printer className="w-5 h-5 text-stitch-gold-700" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{p.model}</h3>
                    <span className="font-mono text-[10px] text-slate-400">{p.assetId} · {p.manufacturer}</span>
                  </div>
                </div>

                <span
                  className={
                    p.status === 'OPERATIONAL'
                      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : p.status === 'NEEDS_CALIBRATION'
                      ? 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200'
                      : 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-700 border border-red-200'
                  }
                >
                  {p.status}
                </span>
              </div>

              <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Deployed Location:</span>
                  <span className="font-medium text-slate-800">{p.location}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Serial Number:</span>
                  <span className="font-mono text-slate-700">{p.serialNumber}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Assigned Custodian:</span>
                  <span className="text-slate-700">{p.assignedCustodian}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Last Serviced:</span>
                  <span className="font-mono text-slate-600">{p.lastServicedDate}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">Asset Type: {p.assetType}</span>

              <div className="flex items-center gap-1.5">
                {p.status !== 'OPERATIONAL' ? (
                  <button
                    type="button"
                    onClick={() => updatePeripheralStatus(p.assetId, 'OPERATIONAL')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold transition-colors"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Set Operational</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => updatePeripheralStatus(p.assetId, 'NEEDS_CALIBRATION')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition-colors"
                  >
                    <Wrench className="w-3.5 h-3.5 text-slate-500" />
                    <span>Log Service</span>
                  </button>
                )}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
