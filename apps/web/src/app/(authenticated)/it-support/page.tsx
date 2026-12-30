'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { useItSupportStore } from '@/lib/use-itsupport-store';
import {
  Monitor,
  ClipboardCheck,
  KeyRound,
  Server,
  HardDrive,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EquipmentState, TicketBoard } from '@/components/dashboards/system-desks';
import { Panel, QuickLinks } from '@/components/dashboards/parts';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';

export default function ItSupportOverviewPage() {
  const { overview, tickets, loading, error } = useItSupportStore();
  const metrics = overview?.metrics;

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={Monitor}
        accent="slate"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/it-support/tickets">
              <Button className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer">
                <ClipboardCheck className="w-4 h-4 mr-1.5 text-[#D9A574]" />
                Helpdesk Tickets ({metrics?.openTicketsCount ?? '…'})
              </Button>
            </Link>
            <Link href="/it-support/passwords">
              <Button variant="outline" className="rounded-xl text-xs font-bold border-slate-200 cursor-pointer">
                <KeyRound className="w-4 h-4 mr-1.5 text-[#0B1843]" />
                Account Recovery
              </Button>
            </Link>
          </div>
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <TicketBoard tickets={tickets} loaded={!loading || tickets.length > 0} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <EquipmentState metrics={metrics ?? null} />
        <Panel title="Work areas" className="lg:col-span-2">
          <QuickLinks
            links={[
              { href: '/it-support/workstations', label: 'Workstations', icon: Monitor },
              { href: '/it-support/hardware', label: 'Hardware & Software Inventory', icon: HardDrive },
              { href: '/it-support/telemetry', label: 'System health', icon: Server },
            ]}
          />
        </Panel>
      </div>
    </div>
  );
}
