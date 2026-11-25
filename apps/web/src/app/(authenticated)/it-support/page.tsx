'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  LifeBuoy,
  Monitor,
  Wifi,
  KeyRound,
  CheckCircle,
  Clock,
  Search,
  Filter,
  AlertCircle,
  RotateCcw,
  ShieldCheck,
  Server,
  Printer,
  HardDrive,
  Activity,
  ArrowRight,
  ExternalLink,
  PlusCircle,
  Sparkles,
  User,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useItSupportStore } from '@/lib/use-itsupport-store';

export default function ItSupportConsolePage() {
  const {
    tickets,
    workstations,
    accessPoints,
    passwordResets,
    peripherals,
    ticketFilter,
    setTicketFilter,
    resolveTicket,
    feedbackMessage,
    setFeedbackMessage,
  } = useItSupportStore();

  const [activeTab, setActiveTab] = useState<'TICKETS' | 'WORKSTATIONS'>('TICKETS');

  const filteredTickets = tickets.filter((t) => {
    if (ticketFilter === 'ALL') return true;
    return t.category === ticketFilter;
  });

  const onlineWorkstationsCount = workstations.filter((w) => w.status === 'ONLINE').length;
  const pendingPasswordResetsCount = passwordResets.filter((p) => p.status === 'PENDING_PHYSICAL_VERIFICATION').length;
  const operationalPeripheralsCount = peripherals.filter((p) => p.status === 'OPERATIONAL').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <LifeBuoy className="w-4 h-4" />
            <span>Campus Technical Infrastructure & Helpdesk · ACT-14</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            IT Support & Operations Workspace
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Campus workstation inventory, staff credential recovery, helpdesk ticket triage, and network diagnostics
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/it-support/tickets"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Create Support Ticket</span>
          </Link>
          <Link
            href="/it-support/passwords"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors shadow-2xs"
          >
            <KeyRound className="w-4 h-4 text-stitch-gold-700" />
            <span>MFA Recovery Desk</span>
          </Link>
        </div>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_14}
        customNotice="IT Support Specialist Authority: Hardware assets, local network health, and first-tier password/MFA assistance (SC-05). Security policy alteration, database secrets, and academic marks remain restricted (BR-030)."
      />

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between animate-in fade-in duration-200">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            {feedbackMessage}
          </span>
          <button
            onClick={() => setFeedbackMessage(null)}
            className="text-emerald-700 font-bold hover:underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* IT Infrastructure KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Open Tickets</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {tickets.filter((t) => t.status !== 'RESOLVED').length}
            </span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Active Queue</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>Avg Response: 14 Mins</span>
            <Link href="/it-support/tickets" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>View</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Workstations Online</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {onlineWorkstationsCount} / {workstations.length}
            </span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
              {((onlineWorkstationsCount / workstations.length) * 100).toFixed(1)}%
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <Monitor className="w-3.5 h-3.5 text-emerald-600" />
              <span>Computer Labs 1 & 2 Active</span>
            </div>
            <Link href="/it-support/workstations" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>Manage</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Campus Bandwidth</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">48 Mbps</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">Ethio Telecom</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <Wifi className="w-3.5 h-3.5 text-sky-600" />
              <span>Primary Fiber + 4G Standby</span>
            </div>
            <Link href="/it-support/network" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>Map</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border hover:shadow-md transition-shadow">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">MFA Resets Pending</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {pendingPasswordResetsCount}
            </span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">SC-05 Gate</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <div className="flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5 text-slate-400" />
              <span>In-Person ID Verification</span>
            </div>
            <Link href="/it-support/passwords" className="text-stitch-primary hover:underline font-bold flex items-center gap-0.5">
              <span>Verify</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </Card>
      </div>

      {/* IT Support 10-Module Navigation Directory */}
      <Card className="p-6 bg-white border-stitch-border">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <Server className="w-4 h-4 text-stitch-gold-700" />
          <span>Operational Modules & Technical Sub-consoles (ACT-14)</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { title: 'Helpdesk & Incidents', href: '/it-support/tickets', desc: 'Ticket triage & dispatch', icon: LifeBuoy, badge: `${tickets.length} Total` },
            { title: 'Workstation Nodes', href: '/it-support/workstations', desc: 'Labs & OPAC terminals', icon: Monitor, badge: '88 Nodes' },
            { title: 'Network Infrastructure', href: '/it-support/network', desc: 'Fiber & UniFi AP status', icon: Wifi, badge: '5 APs' },
            { title: 'Credential Resets', href: '/it-support/passwords', desc: 'Supervised MFA & OTP (SC-05)', icon: KeyRound, badge: 'Phys. ID' },
            { title: 'AV & Peripherals', href: '/it-support/hardware', desc: 'Smart boards & Zebra printers', icon: Printer, badge: `${operationalPeripheralsCount} Active` },
            { title: 'Software Licenses', href: '/it-support/software', desc: 'OS seats & antivirus suites', icon: HardDrive, badge: 'Compliant' },
            { title: 'Node Telemetry', href: '/it-support/telemetry', desc: 'UPS power & gateway ping', icon: Activity, badge: '99.9% Up' },
            { title: 'Keleme IT Copilot', href: '/it-support/keleme', desc: 'AI diagnostics & scripts', icon: Sparkles, badge: 'MOD-15' },
            { title: 'Technician Profile', href: '/it-support/profile', desc: 'Technician credentials (Awaiting assignment)', icon: User, badge: '—' },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.href}
                href={m.href}
                className="group p-3.5 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Icon className="w-4 h-4 text-slate-600 group-hover:text-stitch-primary transition-colors" />
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                      {m.badge}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 group-hover:text-stitch-primary transition-colors">
                    {m.title}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-tight">{m.desc}</p>
                </div>
                <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-end text-[10px] font-bold text-stitch-primary group-hover:translate-x-0.5 transition-transform">
                  <ArrowRight className="w-3 h-3" />
                </div>
              </Link>
            );
          })}
        </div>
      </Card>

      {/* Helpdesk Ticket Queue */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-stitch-gold-700" />
              IT Helpdesk & Incident Queue (MOD-15)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Service requests from staff, faculty, and student computing facilities
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={ticketFilter}
              onChange={(e) => setTicketFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Categories</option>
              <option value="HARDWARE">Hardware & Devices</option>
              <option value="PASSWORD_RESET">Credential & MFA</option>
              <option value="SOFTWARE">Software & Systems</option>
              <option value="AUDIO_VISUAL">Audio-Visual & Smart Boards</option>
            </select>
            <Link
              href="/it-support/tickets"
              className="text-xs font-bold text-stitch-primary hover:underline px-2"
            >
              Full Queue →
            </Link>
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {filteredTickets.map((t) => (
            <div key={t.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900">{t.subject}</span>
                  <span
                    className={
                      t.priority === 'HIGH' || t.priority === 'CRITICAL'
                        ? 'px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold'
                        : 'px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold'
                    }
                  >
                    {t.priority}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-600 font-mono text-[10px]">
                    {t.category}
                  </span>
                </div>
                <div className="text-slate-500 text-[11px] flex items-center gap-2 flex-wrap">
                  <span>Ticket: <strong className="font-mono text-slate-700">{t.id}</strong></span>
                  <span>•</span>
                  <span>Requester: <strong className="text-slate-700">{t.requesterName}</strong> ({t.requesterRole})</span>
                  <span>•</span>
                  <span>Location: <span className="text-slate-600">{t.location}</span></span>
                  <span>•</span>
                  <span className="text-slate-400 font-mono">{t.createdAt}</span>
                </div>
              </div>

              {t.status !== 'RESOLVED' ? (
                <button
                  type="button"
                  onClick={() => resolveTicket(t.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 transition-colors shadow-2xs shrink-0 self-start sm:self-center"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Mark Resolved</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0 self-start sm:self-center">
                  <CheckCircle className="w-3.5 h-3.5" />
                  Resolved
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
