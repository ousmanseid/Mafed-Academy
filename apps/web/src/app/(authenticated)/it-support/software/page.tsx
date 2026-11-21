'use client';

import React from 'react';
import Link from 'next/link';
import {
  HardDrive,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Layers,
  ShieldCheck,
  Calendar,
  Users,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useItSupportStore } from '@/lib/use-itsupport-store';

export default function SoftwareLicensesPage() {
  const { licenses } = useItSupportStore();

  const totalSeats = licenses.reduce((acc, l) => acc + l.totalSeats, 0);
  const assignedSeats = licenses.reduce((acc, l) => acc + l.assignedSeats, 0);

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
            <span>Digital Assets & Compliance</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Software Licenses & Lab Tooling Registry
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Institutional operating system subscriptions, antivirus definition status, and specialty student software seats
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>100% License Compliance</span>
          </span>
        </div>
      </div>

      {/* Summary KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Managed Seats</span>
          <div className="text-2xl font-black text-slate-900 mt-2">{totalSeats}</div>
          <p className="text-xs text-slate-500 mt-1">Across lab workstations, faculty kiosks & admin PCs</p>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Assigned Seats</span>
          <div className="text-2xl font-black text-stitch-primary mt-2">{assignedSeats}</div>
          <p className="text-xs text-slate-500 mt-1">{totalSeats - assignedSeats} unallocated floating seats remaining</p>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Antivirus Definition Engine</span>
          <div className="text-2xl font-black text-emerald-600 mt-2">Up to Date</div>
          <p className="text-xs text-slate-500 mt-1">ClamAV Daily Database Signature #27402 (Active)</p>
        </Card>
      </div>

      {/* Licenses Catalog */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-stitch-gold-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Institutional Software Licenses & Entitlements
            </h3>
          </div>
          <span className="text-xs text-slate-500">Audited per Academic Quarter</span>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {licenses.map((l) => (
            <div key={l.licenseId} className="py-4 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-800 text-xs px-2 py-0.5 rounded bg-slate-100">
                    {l.licenseId}
                  </span>
                  <h4 className="font-bold text-slate-900 text-sm">{l.softwareName}</h4>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                    {l.complianceStatus}
                  </span>
                </div>

                <div className="text-xs font-bold text-slate-700">
                  {l.assignedSeats} / {l.totalSeats} Seats ({((l.assignedSeats / l.totalSeats) * 100).toFixed(0)}%)
                </div>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-stitch-primary h-full rounded-full"
                  style={{ width: `${(l.assignedSeats / l.totalSeats) * 100}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-slate-500 pt-1">
                <span>Publisher: <strong className="text-slate-700">{l.publisher}</strong></span>
                <span>•</span>
                <span>Version: <strong className="font-mono text-slate-700">{l.version}</strong></span>
                <span>•</span>
                <span>Type: <strong className="text-slate-700">{l.licenseType}</strong></span>
                <span>•</span>
                <span>Expiry: <strong className="text-slate-700">{l.expiryDate}</strong></span>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
