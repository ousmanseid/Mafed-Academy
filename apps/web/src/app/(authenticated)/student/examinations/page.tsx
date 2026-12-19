'use client';

import React from 'react';
import { Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';
import { PreliminaryResultsPanel } from '@/components/academics/preliminary-results-panel';

/**
 * Assessment marks (Test, Assignment, Final) as they are saved by teachers, before final approval.
 * Final examination scheduling, hall seating and examination rules were removed from the system.
 */
export default function StudentExaminationsPage() {
  const { profile } = useStudentStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Clock className="w-4 h-4 text-stitch-gold" />
          <span>Assessments &amp; Preliminary Results</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Examinations &amp; Preliminary Results</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          {[profile.academicYear, profile.grade && `Grade ${profile.grade}`, profile.section && `Section ${profile.section}`, profile.stream && `Stream: ${profile.stream}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Marks your teachers save appear here as preliminary results until the Department Head, Grade Head and Registrar approve them."
      />

      <Card className="p-5 bg-white border-stitch-border">
        <PreliminaryResultsPanel canComplain />
      </Card>
    </div>
  );
}
