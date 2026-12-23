'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  CalendarPlus,
  Edit3,
  Eye,
  ShieldCheck,
  QrCode,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { getCachedSnapshot, invalidateClientCache, showThenRefresh, expireClientCache } from '@/lib/client-cache';
import { useProgressiveRows } from '@/lib/use-progressive-rows';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  CurriculumItemDto,
  RegistrarStudentRow,
  extractApiError,
} from '@/components/registrar/types';
import { StudentRecordsModal } from '@/components/registrar/student-records-modal';
import {
  AddAcademicYearModal,
  EditStudentModal,
  StudentProfileModal,
} from '@/components/registrar/student-management-modals';

export default function RegistrarStudentsPage() {
  const [students, setStudents] = useState<RegistrarStudentRow[]>([]);
  const drawnStudents = useProgressiveRows(students);
  const [years, setYears] = useState<AcademicYearDto[]>([]);
  const [grades, setGrades] = useState<GradeDto[]>([]);
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [streams, setStreams] = useState<StreamDto[]>([]);
  const [curricula, setCurricula] = useState<CurriculumItemDto[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [yearFilter, setYearFilter] = useState('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [semesterFilter, setSemesterFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [pathwayFilter, setPathwayFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');

  const [isLoading, setIsLoading] = useState(true);
  const [busyStudentKey, setBusyStudentKey] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const [recordsStudentId, setRecordsStudentId] = useState<string | null>(null);
  const [addYearStudent, setAddYearStudent] = useState<RegistrarStudentRow | null>(null);
  const [editStudent, setEditStudent] = useState<RegistrarStudentRow | null>(null);
  const [profileStudent, setProfileStudent] = useState<RegistrarStudentRow | null>(null);

  const requestSeq = useRef(0);
  const loadRoster = useCallback(async (silent = false, force = false) => {
    const mine = ++requestSeq.current;
    try {
      const qs = new URLSearchParams();
      if (debouncedSearch) qs.set('q', debouncedSearch);
      if (yearFilter !== 'ALL') qs.set('academicYearId', yearFilter);
      if (gradeFilter !== 'ALL') qs.set('gradeId', gradeFilter);
      if (sectionFilter !== 'ALL') qs.set('sectionId', sectionFilter);
      if (semesterFilter !== 'ALL') qs.set('semester', semesterFilter);
      if (statusFilter !== 'ALL') qs.set('registrationStatus', statusFilter);
      if (pathwayFilter !== 'ALL') qs.set('pathway', pathwayFilter);
      if (modeFilter !== 'ALL') qs.set('accountManagementMode', modeFilter);

      const url = `/api/v1/registrar/students?${qs.toString()}`;
      if (force) expireClientCache('/api/v1/registrar/students');
      if (!silent) setIsLoading(force || !getCachedSnapshot(url));
      await showThenRefresh<any>(url, (json) => {
        if (mine !== requestSeq.current || !json?.success) return; // a later search or filter has priority
        setStudents(json.students || []);
        setYears(json.academicYears || []);
        setGrades(json.grades || []);
        setSections(json.sections || []);
        setStreams(json.streams || []);
        setCurricula(json.curricula || []);
      }, { ttlMs: 15_000, force });
    } finally {
      if (mine === requestSeq.current) setIsLoading(false);
    }
  }, [debouncedSearch, yearFilter, gradeFilter, sectionFilter, semesterFilter, statusFilter, pathwayFilter, modeFilter]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  useRealtimeSync(['registrar', 'students', 'parents'], () => void loadRoster(true, true));

  const handleWithdraw = async (student: RegistrarStudentRow) => {
    if (busyStudentKey) return;
    const reason = window.prompt(`Enter mandatory withdrawal reason for ${student.fullName}:`);
    if (!reason || reason.trim().length < 3) return;
    setBusyStudentKey(`withdraw:${student.id}`);
    try {
      const res = await fetch(`/api/v1/registrar/students/${encodeURIComponent(student.id)}/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ withdrawalDate: new Date().toISOString().slice(0, 10), reason: reason.trim() }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        invalidateClientCache('/api/v1/registrar/');
        setFeedbackNotice(`Student ${student.studentCode} marked Withdrawn with full history preserved.`);
        await loadRoster(true, true);
      } else {
        setFeedbackNotice(`Error: ${extractApiError(json, 'Failed to withdraw student')}`);
      }
    } finally {
      setBusyStudentKey(null);
    }
  };

  const handleResendEmail = async (student: RegistrarStudentRow) => {
    if (busyStudentKey) return;
    setBusyStudentKey(`email:${student.id}`);
    try {
      const res = await fetch('/api/v1/registrar/resend-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ identifier: student.studentCode }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        const sent = Boolean(json.emailSent ?? json.data?.emailSent);
        setFeedbackNotice(
          sent
            ? `Portal credentials email dispatched for ${student.studentCode}.`
            : `Email dispatch status for ${student.studentCode}: ${json.emailStatus || json.emailError || 'CHECK_SMTP'}.`,
        );
        invalidateClientCache('/api/v1/registrar/');
        await loadRoster(true, true);
      } else {
        setFeedbackNotice(`Error: ${extractApiError(json, 'Failed to resend email')}`);
      }
    } finally {
      setBusyStudentKey(null);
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
            Combined multi-year student filtering, permanent Student ID enrollment across academic years, guardian management, and academic history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadRoster(false, true)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Link href="/registrar/sections">
            <Button variant="outline" className="text-xs border-stitch-border">
              <ArrowRightLeft className="w-4 h-4 mr-1 text-slate-600" />
              Sections
            </Button>
          </Link>
          <Link href="/registrar/guardians">
            <Button variant="outline" className="text-xs border-stitch-border">
              <ShieldCheck className="w-4 h-4 mr-1 text-[#0B1843]" />
              Guardians
            </Button>
          </Link>
          <Link href="/registrar/id-cards">
            <Button variant="outline" className="text-xs border-stitch-border">
              <QrCode className="w-4 h-4 mr-1 text-[#0B1843]" />
              Digital IDs
            </Button>
          </Link>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Student lifecycle transitions, multi-year enrollments preserving permanent Student IDs (IC-01), and guardian bindings."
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
        {/* Combined Backend Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Name, Student ID, Email, Phone..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
            />
          </div>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Academic Years</option>
            {years.map((y) => (
              <option key={y.id} value={y.id}>{y.name}</option>
            ))}
          </select>

          <select
            value={gradeFilter}
            onChange={(e) => {
              setGradeFilter(e.target.value);
              setSectionFilter('ALL');
            }}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Grades</option>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>

          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Sections</option>
            {sections
              .filter((s) => gradeFilter === 'ALL' || s.gradeId === gradeFilter)
              .map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.grade?.name || ''})</option>
              ))}
          </select>

          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Semesters</option>
            <option value="Semester 1">Semester 1</option>
            <option value="Semester 2">Semester 2</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Registration Statuses</option>
            <option value="Active">Active</option>
            <option value="Withdrawn">Withdrawn</option>
            <option value="Repeating">Repeating</option>
            <option value="Completed">Completed</option>
            <option value="TransferredOut">Transferred Out</option>
          </select>

          <select
            value={pathwayFilter}
            onChange={(e) => setPathwayFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Student Types</option>
            <option value="New">New Student</option>
            <option value="Transfer">Transfer</option>
            <option value="Returning">Returning / Promoted</option>
            <option value="Direct">Direct Registration</option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="p-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">Self &amp; Guardian Modes</option>
            <option value="Self">Self Account</option>
            <option value="Guardian">Guardian Account</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-2.5 px-3">Permanent ID</th>
                <th className="py-2.5 px-3">Student &amp; Mode</th>
                <th className="py-2.5 px-3">Latest Year / Grade / Section</th>
                <th className="py-2.5 px-3">Guardians &amp; ID</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    {isLoading ? 'Querying PostgreSQL student registry...' : 'No students match the selected filter criteria.'}
                  </td>
                </tr>
              ) : (
                drawnStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-mono font-bold text-[#0B1843]">
                      <div>{st.studentCode}</div>
                      <div className="text-[10px] text-slate-500 font-normal">
                        {(st.enrollments?.length || 0)} Year(s)
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-bold text-slate-900 block">{st.fullName}</span>
                      <span className="text-[11px] font-mono text-slate-500 block">
                        @{st.username} · {st.email}
                      </span>
                      <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-slate-100 text-[10px] font-semibold text-slate-700">
                        Mode: {st.accountManagementMode || 'Self'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-semibold text-slate-800 block">
                        {st.latestEnrollment?.gradeName || 'N/A'} ({st.latestEnrollment?.academicYearName || st.latestEnrollment?.academicYear || ''})
                      </span>
                      <span className="text-slate-500 block">
                        {st.latestEnrollment?.sectionName || 'No section'} · {st.latestEnrollment?.pathway || ''}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-[11px]">
                        Guardians: <strong>{st.guardians?.length || 0}</strong>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        ID: {st.activeIdCard?.cardSerial || 'Pending'}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${st.lifecycleStatus === 'Withdrawn'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                          }`}
                      >
                        {st.lifecycleStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <Button size="sm" variant="outline" onClick={() => setProfileStudent(st)}>
                          <Eye className="w-3 h-3 mr-1" /> Profile
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setEditStudent(st)}>
                          <Edit3 className="w-3 h-3 mr-1" /> Edit
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setAddYearStudent(st)}>
                          <CalendarPlus className="w-3 h-3 mr-1" /> + Year
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRecordsStudentId(st.id)}>
                          <FileText className="w-3 h-3 mr-1" /> Records
                        </Button>
                        <Link href={`/registrar/guardians?q=${encodeURIComponent(st.studentCode)}`}>
                          <Button size="sm" variant="outline">
                            <ShieldCheck className="w-3 h-3 mr-1" /> Guardians
                          </Button>
                        </Link>
                        <Link href={`/registrar/id-cards?q=${encodeURIComponent(st.studentCode)}`}>
                          <Button size="sm" variant="outline">
                            <QrCode className="w-3 h-3 mr-1" /> ID
                          </Button>
                        </Link>
                        <Button size="sm" variant="outline" disabled={busyStudentKey !== null} onClick={() => void handleResendEmail(st)}>
                          <Mail className="w-3 h-3 mr-1" /> Email
                        </Button>
                        {st.lifecycleStatus !== 'Withdrawn' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyStudentKey !== null}
                            onClick={() => void handleWithdraw(st)}
                            className="text-rose-700 border-rose-200 hover:bg-rose-50"
                          >
                            <UserX className="w-3 h-3 mr-1" /> Withdraw
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {profileStudent && (
        <StudentProfileModal
          student={profileStudent}
          onClose={() => setProfileStudent(null)}
          onOpenEdit={() => {
            const target = profileStudent;
            setProfileStudent(null);
            setEditStudent(target);
          }}
          onOpenRecords={() => {
            const targetId = profileStudent.id;
            setProfileStudent(null);
            setRecordsStudentId(targetId);
          }}
          onOpenAddYear={() => {
            const target = profileStudent;
            setProfileStudent(null);
            setAddYearStudent(target);
          }}
        />
      )}

      {editStudent && (
        <EditStudentModal
          student={editStudent}
          onClose={() => setEditStudent(null)}
          onSuccess={(msg) => {
            setEditStudent(null);
            setFeedbackNotice(msg);
            void loadRoster(true);
          }}
        />
      )}

      {addYearStudent && (
        <AddAcademicYearModal
          student={addYearStudent}
          years={years}
          grades={grades}
          sections={sections}
          streams={streams}
          curricula={curricula}
          onClose={() => setAddYearStudent(null)}
          onSuccess={(msg) => {
            setAddYearStudent(null);
            setFeedbackNotice(msg);
            void loadRoster(true);
          }}
        />
      )}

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
