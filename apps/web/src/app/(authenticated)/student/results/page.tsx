'use client';

import React from 'react';
import { Award, Printer } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { PreliminaryResultsPanel } from '@/components/academics/preliminary-results-panel';

export default function StudentResultsPage() {
  const { profile } = useStudentStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs" data-print-hide>
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold text-stitch-gold-700 uppercase tracking-wider mb-0.5">
            <Award className="w-4 h-4 text-stitch-gold" />
            <span>Certified Numerical Transcripts &amp; Results</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Official Academic Results &amp; Multi-Year Records
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Scholar: <strong className="text-slate-900">{profile.fullName || 'Student'}</strong> · Permanent ID:{' '}
            <span className="font-mono text-stitch-primary font-bold">{profile.studentIdNumber || 'N/A'}</span> ·{' '}
            {profile.grade} ({profile.section})
          </p>
        </div>

        <Button
          onClick={() => typeof window !== 'undefined' && window.print()}
          className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
        >
          <Printer className="w-4 h-4 mr-1.5" />
          Print Numerical Report Card
        </Button>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="MAFED Numerical Grading Standard: one table per academic year with each subject's First Semester, Second Semester and Average (out of 100), the totals, averages and your rank in your section and grade. Results appear once the Registrar approves them. No letter grades or subject ranks."
      />

      <Card className="p-6 bg-white border-stitch-border">
        <StudentAcademicRecordsPanel />
      </Card>

      <Card className="p-6 bg-white border-stitch-border">
        <div className="mb-4">
          <h2 className="text-lg font-extrabold text-slate-900 font-heading">
            Current-Term Preliminary Marks
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Marks your teachers save appear here as preliminary results until the Department Head, Grade Head and Registrar approve them.
          </p>
        </div>
        <PreliminaryResultsPanel canComplain />
      </Card>
    </div>
  );
}
