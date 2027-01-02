'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { Printer } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useStudentStore } from '@/lib/use-student-store';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { SchoolStamp } from '@/components/signatures/school-stamp';

export default function StudentResultsPage() {
  const tr = useT();
  const { profile } = useStudentStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <p className="hidden text-sm font-bold text-slate-900 print:block">{tr('Mafed Academy')}</p>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('My results')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            <strong className="text-slate-900">{profile.fullName || tr('Student')}</strong> · {profile.studentIdNumber || ''} ·{' '}
            {profile.section ? `${tr(profile.grade)} (${tr(profile.section)})` : profile.grade}
          </p>
        </div>

        <Button
          onClick={() => typeof window !== 'undefined' && window.print()}
          className="max-sm:self-start max-sm:border max-sm:border-slate-300 max-sm:bg-white max-sm:text-stitch-primary max-sm:hover:bg-slate-50 bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
        >
          <Printer className="w-4 h-4 mr-1.5" />
          {tr('Print')}
        </Button>
      </div>

      <Card className="p-6 max-sm:p-0 max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none bg-white border-stitch-border">
        <StudentAcademicRecordsPanel />
        <SchoolStamp />
      </Card>
    </div>
  );
}
