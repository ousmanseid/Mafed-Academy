'use client';

import React from 'react';
import Link from 'next/link';
import { useDeptHeadStore } from '@/lib/use-depthead-store';
import { Users, Mail, ArrowLeft, AlertTriangle, Loader2 } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function TeacherDepartmentFacultyPage() {
  const { faculty, overview, loading, error } = useDeptHeadStore();

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <Link href="/teacher/department" className="text-xs font-bold text-[#0C3B2E] hover:underline inline-flex items-center gap-1 mb-2">
          <ArrowLeft className="w-3.5 h-3.5" /> Department Head Overview
        </Link>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900">
          {overview?.appointment.departmentName || 'Department'} Faculty Load
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Teachers actively assigned to subjects within your department.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && faculty.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading department teaching assignments...</span>
        </Card>
      ) : faculty.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No faculty members are currently assigned to subjects in this department.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {faculty.map((member) => (
            <Card key={member.employeeId} className="p-5 bg-white border-slate-200 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0C3B2E]" />
                  <span>{member.fullName}</span>
                </h3>
                <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  {member.employeeCode}
                </span>
              </div>
              {member.email && (
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" /> {member.email}
                </p>
              )}
              <p className="text-xs text-slate-700 pt-1">
                <strong>Subjects:</strong> {member.subjects.join(', ')}
              </p>
              <p className="text-xs text-slate-600">
                <strong>Sections ({member.sections.length}):</strong> {member.sections.join(', ')}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
