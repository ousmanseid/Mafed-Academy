'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { useDirectorStore } from '@/lib/use-director-store';
import { Activity, AlertTriangle, Award, Landmark, Megaphone, Shield, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { DirectorDecisions, EnrollmentByGrade, IncomeByMonth, SchoolBand } from '@/components/dashboards/director-desk';
import { QuickLinks, WhenReady } from '@/components/dashboards/parts';

export default function SchoolDirectorOverviewPage() {
  const { overview, loading, error } = useDirectorStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={Landmark}
        accent="bronze"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/director/appeals">
              <Button className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 rounded-xl text-xs font-bold cursor-pointer">
                <Shield className="w-4 h-4 mr-1.5 text-[#D9A574]" />
                Review Appeals &amp; Approvals
              </Button>
            </Link>
            <Link href="/director/appointments">
              <Button variant="outline" className="rounded-xl text-xs font-bold border-slate-200 cursor-pointer">
                <Award className="w-4 h-4 mr-1.5 text-[#0B1843]" />
                Leadership Appointments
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

      <WhenReady ready={Boolean(overview) || !loading}>
      <SchoolBand overview={overview} loading={loading} />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <DirectorDecisions overview={overview} loading={loading} />
        <div className="grid min-w-0 gap-5">
          <EnrollmentByGrade overview={overview} loading={loading} />
          <IncomeByMonth />
        </div>
      </div>

      <QuickLinks
        links={[
          { href: '/director/analytics', label: 'School statistics', icon: Activity },
          { href: '/director/circulars', label: 'Announcements', icon: Megaphone },
          { href: '/director/faculty', label: 'Teachers', icon: Users },
        ]}
      />
      </WhenReady>
    </div>
  );
}
