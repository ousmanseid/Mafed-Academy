'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  CheckCircle,
  ArrowRightLeft,
  UserX,
  FileText,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import {
  AcademicYearDto,
  GradeDto,
  RegistrarStudentRow,
  extractApiError,
} from '@/components/registrar/types';
import { StudentRecordsModal } from '@/components/registrar/student-records-modal';

export default function RegistrarStudentsPage() {
  const [students, setStudents] = useState<RegistrarStudentRow[]>([]);
  const [years, setYears] = useState<AcademicYearDto[]>([]);
  const [grades, setGrades] = useState<GradeDto[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [recordsStudentId, setRecordsStudentId] = useState<string | null>(null);

  const loadRoster = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch('/api/v1/registrar/students', { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setStudents(json.students || []);
        setYears(json.academicYears || []);
        setGrades(json.grades || []);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useRealtimeSync(['registrar', 'students'], () => void loadRoster(true));

  const filteredStudents = students.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      (s.latestEnrollment?.sectionName || '').toLowerCase().includes(q);
    const matchesGrade = gradeFilter === 'ALL' || s.latestEnrollment?.gradeName === gradeFilter;
    const matchesStatus = statusFilter === 'ALL' || s.lifecycleStatus === statusFilter;
    return matchesSearch && matchesGrade && matchesStatus;
  });

  const handleWithdraw = async (student: RegistrarStudentRow) => {
    const reason = window.prompt(`Enter mandatory withdrawal reason for ${student.fullName}:`);
    if (!reason || reason.trim().length < 3) return;
    const res = await fetch(`/api/v1/registrar/students/${encodeURIComponent(student.id)}/withdraw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ withdrawalDate: new Date().toISOString().slice(0, 10), reason: reason.trim() }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      setFeedbackNotice(`Student ${student.studentCode} marked Withdrawn with full history preserved.`);
      await loadRoster(true);
    } else {
      setFeedbackNotice(`Error: ${extractApiError(json, 'Failed to withdraw student')}`);
    }
  };

  const handleResendEmail = async (student: RegistrarStudentRow) => {
    const res = await fetch('/api/v1/registrar/resend-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ identifier: student.studentCode }),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      setFeedbackNotice(`Portal credentials email dispatched for ${student.studentCode}.`);
      await loadRoster(true);
    } else {
      setFeedbackNotice(`Error: ${extractApiError(json, 'Failed to resend email')}`);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Users className="w-4 h-4" />
            <span>Master Student Information Registry · MOD-04</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Student Roster &amp; Enrollment Governance
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Permanent Student IDs, lifecycle state management, academic history access, and portal credentials email status
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadRoster(false)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Link href="/registrar/sections">
            <Button variant="outline" className="text-xs border-stitch-border">
              <ArrowRightLeft className="w-4 h-4 mr-1 text-slate-600" />
              Manage Section Allocations
            </Button>
          </Link>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Student status transitions and permanent record verification (IC-01)."
      />

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" /> {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="font-bold">Dismiss</button>
        </div>
      )}

      <Card className="p-5 bg-white border-stitch-border space-y-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Student ID, full name, or section..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
            />
          </div>
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Grades</option>
            {grades.map((g) => (
              <option key={g.id} value={g.name}>{g.name}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Withdrawn">Withdrawn</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-2.5 px-3">Student ID</th>
                <th className="py-2.5 px-3">Student &amp; Username</th>
                <th className="py-2.5 px-3">Grade / Section</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-3 font-mono font-bold text-[#0C3B2E]">{st.studentCode}</td>
                  <td className="py-3 px-3">
                    <span className="font-bold text-slate-900 block">{st.fullName}</span>
                    <span className="text-[11px] font-mono text-slate-500">{st.username} · {st.email}</span>
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-semibold text-slate-800">{st.latestEnrollment?.gradeName || 'N/A'}</span>
                    <span className="text-slate-500 block">{st.latestEnrollment?.sectionName || 'No section'}</span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        st.lifecycleStatus === 'Withdrawn'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {st.lifecycleStatus}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => setRecordsStudentId(st.id)}>
                        <FileText className="w-3 h-3 mr-1" /> Academic Records
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void handleResendEmail(st)}>
                        <Mail className="w-3 h-3 mr-1" /> Email
                      </Button>
                      {st.lifecycleStatus !== 'Withdrawn' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleWithdraw(st)}
                          className="text-rose-700 border-rose-200 hover:bg-rose-50"
                        >
                          <UserX className="w-3 h-3 mr-1" /> Withdraw
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {recordsStudentId && (
        <StudentRecordsModal
          studentIdOrCode={recordsStudentId}
          years={years}
          grades={grades}
          onClose={() => setRecordsStudentId(null)}
          onSaved={() => loadRoster(true)}
        />
      )}
    </div>
  );
}
