'use client';

import React, { useState } from 'react';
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
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface SupportTicket {
  id: string;
  requesterName: string;
  requesterRole: string;
  subject: string;
  category: 'PASSWORD_RESET' | 'HARDWARE' | 'NETWORK' | 'SOFTWARE';
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  createdAt: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
}

const INITIAL_TICKETS: SupportTicket[] = [
  {
    id: 'TCK-2026-081',
    requesterName: 'Alemayehu Hailemariam',
    requesterRole: 'Teacher (TCH-001)',
    subject: 'Classroom 11-A Projector Display Connection Cable Issue',
    category: 'HARDWARE',
    priority: 'HIGH',
    createdAt: '30 mins ago',
    status: 'OPEN',
  },
  {
    id: 'TCK-2026-082',
    requesterName: 'Rahel Desta',
    requesterRole: 'Teacher (TCH-002)',
    subject: 'MFA Authenticator Device Replacement & Re-enrollment',
    category: 'PASSWORD_RESET',
    priority: 'MEDIUM',
    createdAt: '1 hour ago',
    status: 'IN_PROGRESS',
  },
  {
    id: 'TCK-2026-083',
    requesterName: 'Library Staff',
    requesterRole: 'Staff',
    subject: 'Computer Lab 2 Workstation #14 OS Update Freeze',
    category: 'SOFTWARE',
    priority: 'LOW',
    createdAt: '3 hours ago',
    status: 'OPEN',
  },
];

export default function ItSupportConsolePage() {
  const [tickets, setTickets] = useState<SupportTicket[]>(INITIAL_TICKETS);
  const [ticketFilter, setTicketFilter] = useState('ALL');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleResolveTicket = (id: string) => {
    setTickets((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status: 'RESOLVED' } : t))
    );
    setFeedback(`IT Helpdesk ticket ${id} marked as RESOLVED. Resolution notification dispatched.`);
  };

  const filteredTickets = tickets.filter((t) => {
    if (ticketFilter === 'ALL') return true;
    return t.category === ticketFilter;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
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

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_14}
        customNotice="IT Support Specialist Authority: Hardware assets, local network health, and first-tier password/MFA assistance. Security policy alteration, database secrets, and academic marks remain restricted."
      />

      {/* IT Infrastructure KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Open Tickets</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {tickets.filter((t) => t.status !== 'RESOLVED').length}
            </span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Avg First Response: 14 Mins
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Workstations Online</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">86 / 88</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">97.7%</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Monitor className="w-3.5 h-3.5 text-emerald-600" />
            <span>Computer Labs 1 & 2 Active</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Campus Bandwidth</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">48 Mbps</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">Ethio Telecom</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Wifi className="w-3.5 h-3.5 text-sky-600" />
            <span>Primary Fiber + 4G Backup Link</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">MFA Resets (24h)</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">4</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Verified</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <KeyRound className="w-3.5 h-3.5 text-slate-400" />
            <span>In-person physical verification required</span>
          </div>
        </Card>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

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
            </select>
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {filteredTickets.map((t) => (
            <div key={t.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{t.subject}</span>
                  <span
                    className={
                      t.priority === 'HIGH'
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
                <div className="text-slate-500 text-[11px] flex items-center gap-2">
                  <span>Ticket: <strong className="font-mono text-slate-700">{t.id}</strong></span>
                  <span>•</span>
                  <span>Requester: <strong className="text-slate-700">{t.requesterName}</strong> ({t.requesterRole})</span>
                  <span>•</span>
                  <span className="text-slate-400 font-mono">{t.createdAt}</span>
                </div>
              </div>

              {t.status !== 'RESOLVED' ? (
                <button
                  type="button"
                  onClick={() => handleResolveTicket(t.id)}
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
