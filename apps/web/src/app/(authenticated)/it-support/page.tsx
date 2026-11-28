'use client';

import React from 'react';
import Link from 'next/link';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import {
  Monitor,
  ClipboardCheck,
  KeyRound,
  Activity,
  Server,
  HardDrive,
  ShieldCheck,
  ArrowRight,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function ItSupportOverviewPage() {
  const { overview, tickets, loading, error } = useItSupportStore();
  const metrics = overview?.metrics;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Campus Technical Infrastructure &amp; Helpdesk · ACT-14
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            IT Support &amp; Operations Workspace
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Campus workstations, Wi-Fi infrastructure, supervised account recovery, and live system telemetry.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/it-support/tickets">
            <Button className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer">
              <ClipboardCheck className="w-4 h-4 mr-1.5 text-[#D99B26]" />
              Helpdesk Tickets ({metrics?.openTicketsCount ?? 0})
            </Button>
          </Link>
          <Link href="/it-support/passwords">
            <Button variant="outline" className="rounded-xl text-xs font-bold border-slate-200 cursor-pointer">
              <KeyRound className="w-4 h-4 mr-1.5 text-[#0C3B2E]" />
              Account Recovery
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Open Helpdesk Tickets</p>
          <p className="text-2xl font-serif font-black text-amber-600 mt-1">
            {loading && !overview ? '...' : metrics?.openTicketsCount ?? 0}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            {metrics?.escalatedTicketsCount ?? 0} escalated to Super Admin
          </span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Workstations Online</p>
          <p className="text-2xl font-serif font-black text-[#0C3B2E] mt-1">
            {loading && !overview
              ? '...'
              : `${metrics?.onlineWorkstationsCount ?? 0} / ${metrics?.totalWorkstationsCount ?? 0}`}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">Managed endpoint fleet</span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Campus Access Points</p>
          <p className="text-2xl font-serif font-black text-slate-900 mt-1">
            {loading && !overview
              ? '...'
              : `${metrics?.operationalApsCount ?? 0} / ${metrics?.totalApsCount ?? 0}`}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">Operational APs</span>
        </Card>
        <Card className="p-5 bg-white border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">System Readiness</p>
          <p className="text-2xl font-serif font-black text-[#0C3B2E] mt-1 uppercase">
            {loading && !overview ? '...' : metrics?.dbStatus || 'UNKNOWN'}
          </p>
          <span className="text-[11px] text-slate-500 mt-1 inline-block">
            {metrics?.activeSessionsCount ?? 0} active sessions · {metrics?.lockedAccountsCount ?? 0} locked
          </span>
        </Card>
      </div>

      {/* Helpdesk Queue Preview */}
      <Card className="p-6 bg-white border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-serif font-black text-slate-900">
            IT Helpdesk &amp; Incident Queue
          </h2>
          <Link href="/it-support/tickets" className="text-xs font-bold text-[#0C3B2E] hover:underline flex items-center gap-1">
            Manage All Tickets <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading && tickets.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading helpdesk incidents from PostgreSQL...</span>
          </div>
        ) : tickets.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-100">
            No support tickets logged yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {tickets.slice(0, 6).map((t) => (
              <div key={t.id} className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono font-bold text-[#0C3B2E] mr-2">{t.ticketCode}</span>
                  <span className="font-bold text-slate-900">{t.summary}</span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {t.category} · Requester: {t.requesterName}
                  </p>
                </div>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                  {t.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Asset Navigation Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href="/it-support/workstations">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0C3B2E] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <Monitor className="w-5 h-5 text-[#0C3B2E]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Workstation Fleet</p>
                <p className="text-[11px] text-slate-500">ICT labs &amp; faculty terminals</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
        <Link href="/it-support/hardware">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0C3B2E] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <HardDrive className="w-5 h-5 text-[#D99B26]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Hardware &amp; Software Inventory</p>
                <p className="text-[11px] text-slate-500">
                  {metrics?.hardwareAssetsCount ?? 0} assets · {metrics?.softwareLicensesCount ?? 0} licenses
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
        <Link href="/it-support/telemetry">
          <Card className="p-4 bg-white border-slate-200 hover:border-[#0C3B2E] transition-colors flex items-center justify-between cursor-pointer">
            <div className="flex items-center gap-3">
              <Server className="w-5 h-5 text-[#0C3B2E]" />
              <div>
                <p className="text-xs font-bold text-slate-900">Live System Telemetry</p>
                <p className="text-[11px] text-slate-500">Health readiness &amp; queue metrics</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </Card>
        </Link>
      </div>
    </div>
  );
}
