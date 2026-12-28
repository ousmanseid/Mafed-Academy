'use client';

import React from 'react';
import { Printer } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useStudentStore } from '@/lib/use-student-store';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { SchoolStamp } from '@/components/signatures/school-stamp';

export default function StudentResultsPage() {
  const { profile } = useStudentStore();

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <p className="hidden text-sm font-bold text-slate-900 print:block">Mafed Academy</p>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            My results
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            <strong className="text-slate-900">{profile.fullName || 'Student'}</strong> · {profile.studentIdNumber || ''} ·{' '}
            {profile.section ? `${profile.grade} (${profile.section})` : profile.grade}
          </p>
        </div>

        <Button
          onClick={() => typeof window !== 'undefined' && window.print()}
          className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700"
        >
          <Printer className="w-4 h-4 mr-1.5" />
          Print
        </Button>
      </div>

      <Card className="p-6 bg-white border-stitch-border">
        <StudentAcademicRecordsPanel />
        <SchoolStamp />
      </Card>
    </div>
  );
}
