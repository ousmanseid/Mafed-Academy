'use client';

import { Pager } from '@/components/academics/result-register';
import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { toast, toastResult } from '@/lib/toast';
import Link from 'next/link';
import {
  Users,
  FileCheck,
  Search,
  CheckCircle,
  UserCheck,
  Sparkles,
  PlusCircle,
  Key,
  RefreshCw,
  Mail,
  AlertTriangle,
  Copy,
  Check,
  FileSpreadsheet,
  Award,
  Layers,
  UserX,
  FolderOpen,
  CalendarPlus,
  Edit3,
  Eye,
  GraduationCap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, expireClientCache } from '@/lib/client-cache';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  DepartmentDto,
  SubjectDto,
  CurriculumItemDto,
  RegistrarStudentRow,
  ReadyApplicationRow,
  extractApiError,
} from '@/components/registrar/types';
import { AcademicStructurePanel } from '@/components/registrar/academic-structure-panel';
import {
  EnrollmentRegistrationModal,
  ExcelImportModal,
} from '@/components/registrar/enrollment-and-import-panels';
import {
  StudentRecordsModal,
  ReturningAndWithdrawnPanel,
} from '@/components/registrar/student-records-modal';
import {
  AddAcademicYearModal,
  EditStudentModal,
  StudentProfileModal,
} from '@/components/registrar/student-management-modals';

const ROSTER_PAGE_SIZE = 25;

export default function RegistrarConsolePage() {
  const [activeTab, setActiveTab] = useState<
    'PENDING_ENROLLMENTS' | 'ROSTER' | 'STRUCTURE' | 'RETURNING'
  >('PENDING_ENROLLMENTS');
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  /** Action results (from this page and its panels) appear as toasts, bottom-right. */
  const notify = useCallback((msg: string) => void toastResult(msg), []);
  const [isLoading, setIsLoading] = useState(false);

  // Live PostgreSQL State (hydrated from client snapshot when returning to dashboard)
  const initialRegSnap = getCachedSnapshot<any>('/api/v1/registrar/enrollments?view=desk');
  const initialDeptSnap = getCachedSnapshot<any>('/api/v1/academics/departments');
  const [years, setYears] = useState<AcademicYearDto[]>(() => (initialRegSnap?.success && Array.isArray(initialRegSnap.academicYears) ? initialRegSnap.academicYears : []));
  const [grades, setGrades] = useState<GradeDto[]>(() => (initialRegSnap?.success && Array.isArray(initialRegSnap.grades) ? initialRegSnap.grades : []));
  const [sections, setSections] = useState<SectionDto[]>(() => (initialRegSnap?.success && Array.isArray(initialRegSnap.sections) ? initialRegSnap.sections : []));
  const [streams, setStreams] = useState<StreamDto[]>(() => (initialRegSnap?.success && Array.isArray(initialRegSnap.streams) ? initialRegSnap.streams : []));
  const [departments, setDepartments] = useState<DepartmentDto[]>(() => (Array.isArray(initialDeptSnap?.data) ? initialDeptSnap.data : Array.isArray(initialDeptSnap) ? initialDeptSnap : []));
  const [subjects, setSubjects] = useState<SubjectDto[]>(() => (initialRegSnap?.success && Array.isArray(initialRegSnap.subjects) ? initialRegSnap.subjects : []));
  const [curricula, setCurricula] = useState<CurriculumItemDto[]>(() => (initialRegSnap?.success && Array.isArray(initialRegSnap.curricula) ? initialRegSnap.curricula : []));
  const [readyApplications, setReadyApplications] = useState<ReadyApplicationRow[]>(() => (initialRegSnap?.success && Array.isArray(initialRegSnap.readyApplications) ? initialRegSnap.readyApplications : []));
  const [studentCounts, setStudentCounts] = useState<{ total: number; active: number } | null>(() => initialRegSnap?.studentCounts ?? null);
  // The roster tab shows one page at a time, searched and filtered in the database.
  const [roster, setRoster] = useState<{ students: RegistrarStudentRow[]; total: number } | null>(null);
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterError, setRosterError] = useState(false);
  const rosterSeq = useRef(0);
  const [assigningStudentId, setAssigningStudentId] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);

  // Modals
  const [enrollModalState, setEnrollModalState] = useState<{
    mode: 'APPLICANT' | 'DIRECT';
    applicant?: ReadyApplicationRow | null;
  } | null>(null);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [recordsStudentId, setRecordsStudentId] = useState<string | null>(null);
  const [profileStudent, setProfileStudent] = useState<RegistrarStudentRow | null>(null);
  const [editStudent, setEditStudent] = useState<RegistrarStudentRow | null>(null);
  const [addYearStudent, setAddYearStudent] = useState<RegistrarStudentRow | null>(null);
  const [withdrawStudentTarget, setWithdrawStudentTarget] = useState<RegistrarStudentRow | null>(null);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawDate, setWithdrawDate] = useState(new Date().toISOString().slice(0, 10));

  // Registration Result Banner (No plaintext password storage)
  const [enrollmentResult, setEnrollmentResult] = useState<{
    studentId: string;
    username: string;
    fullName: string;
    grade?: string;
    section: string;
    recipientEmail?: string;
    accountStatus?: string;
    accountManagementMode?: string;
    emailSent?: boolean;
    emailStatus?: string;
    emailError?: string;
    registrationStatus?: string;
    accountProvisioningStatus?: string;
    credentialsDeliveryStatus?: string;
    studentActivationStatus?: string;
    guardianResult?: any;
  } | null>(null);
  const [copiedUsername, setCopiedUsername] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const loadRegistrarData = useCallback(async (silent = false, force = silent) => {
    if (!silent && !getCachedSnapshot('/api/v1/registrar/enrollments?view=desk')) setIsLoading(true);
    try {
      if (force) expireClientCache('/api/v1/registrar/enrollments');
      const [regOut, deptOut] = await Promise.all([
        cachedJsonFetch<any>('/api/v1/registrar/enrollments?view=desk', { ttlMs: 15_000, force }).catch(() => null),
        cachedJsonFetch<any>('/api/v1/academics/departments', { ttlMs: 60_000, force }).catch(() => null),
      ]);
      const regRes = regOut?.ok ? regOut.data : null;
      const deptRes = deptOut?.ok ? deptOut.data : null;

      if (regRes?.success) {
        if (Array.isArray(regRes.academicYears)) setYears(regRes.academicYears);
        if (Array.isArray(regRes.grades)) setGrades(regRes.grades);
        if (Array.isArray(regRes.sections)) setSections(regRes.sections);
        if (Array.isArray(regRes.streams)) setStreams(regRes.streams);
        if (Array.isArray(regRes.subjects)) setSubjects(regRes.subjects);
        if (Array.isArray(regRes.curricula)) setCurricula(regRes.curricula);
        if (Array.isArray(regRes.readyApplications)) setReadyApplications(regRes.readyApplications);
        if (regRes.studentCounts) setStudentCounts(regRes.studentCounts);
      }
      if (Array.isArray(deptRes?.data)) setDepartments(deptRes.data);
      else if (Array.isArray(deptRes)) setDepartments(deptRes);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRegistrarData();
  }, [loadRegistrarData]);

  const rosterUrl = useMemo(() => {
    const q = new URLSearchParams({ view: 'roster', page: String(rosterPage), pageSize: String(ROSTER_PAGE_SIZE) });
    if (searchQuery.trim()) q.set('q', searchQuery.trim());
    if (yearFilter !== 'ALL') q.set('academicYearId', yearFilter);
    if (gradeFilter !== 'ALL') q.set('gradeId', gradeFilter);
    if (sectionFilter !== 'ALL') q.set('sectionId', sectionFilter);
    if (statusFilter !== 'ALL') q.set('registrationStatus', statusFilter);
    if (modeFilter !== 'ALL') q.set('accountManagementMode', modeFilter);
    return `/api/v1/registrar/students?${q}`;
  }, [rosterPage, searchQuery, yearFilter, gradeFilter, sectionFilter, statusFilter, modeFilter]);
  useEffect(() => setRosterPage(1), [searchQuery, yearFilter, gradeFilter, sectionFilter, statusFilter, modeFilter]);

  const loadRoster = useCallback(async (force = false) => {
    const mine = ++rosterSeq.current;
    if (force) expireClientCache('/api/v1/registrar/students');
    const res = await cachedJsonFetch<any>(rosterUrl, { ttlMs: 15_000, force }).catch(() => null);
    if (mine !== rosterSeq.current) return; // a later search or filter has priority
    const ok = Boolean(res?.ok && res.data?.success);
    setRosterError(!ok);
    if (ok) setRoster({ students: res!.data.students, total: res!.data.total });
  }, [rosterUrl]);

  useEffect(() => {
    if (activeTab !== 'ROSTER') return;
    const timer = setTimeout(() => void loadRoster(), searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
  }, [activeTab, loadRoster, searchQuery]);

  /** After a change: the queue and counts, and the roster page when it is open. */
  const refreshAll = useCallback(async () => {
    await Promise.all([loadRegistrarData(true), activeTab === 'ROSTER' ? loadRoster(true) : expireClientCache('/api/v1/registrar/students')]);
  }, [loadRegistrarData, loadRoster, activeTab]);

  useRealtimeSync(['registrar', 'admissions', 'finance', 'students'], () => {
    void refreshAll();
  });

  const handleCopyUsername = () => {
    if (!enrollmentResult?.username || typeof navigator === 'undefined') return;
    navigator.clipboard.writeText(enrollmentResult.username);
    setCopiedUsername(true);
    setTimeout(() => setCopiedUsername(false), 2000);
  };

  const handleResendCredentials = async (identifier: string) => {
    setIsResending(true);
    try {
      const res = await fetch('/api/v1/registrar/resend-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ identifier }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        const d = json.data || json;
        setEnrollmentResult((prev) =>
          prev
            ? {
                ...prev,
                emailSent: Boolean(d.emailSent),
                emailStatus: d.credentialsDeliveryStatus || d.emailStatus,
                emailError: d.emailError,
                registrationStatus: d.registrationStatus,
                accountProvisioningStatus: d.accountProvisioningStatus,
                credentialsDeliveryStatus: d.credentialsDeliveryStatus,
                studentActivationStatus: d.studentActivationStatus,
              }
            : null,
        );
        toastResult(
          d.emailSent
            ? `Portal credentials email dispatched to ${d.toEmail || identifier}.`
            : `Credential delivery failed for ${identifier}: ${d.credentialsDeliveryStatus || d.emailStatus || 'unknown'}${d.emailError ? ` (${d.emailError})` : ''}`,
        );
        await refreshAll();
      } else {
        toast.error(`${extractApiError(json, 'Could not resend credentials')}`);
      }
    } finally {
      setIsResending(false);
    }
  };

  const handleAssignSection = async (studentId: string, sectionId: string) => {
    if (!sectionId || assigningStudentId === studentId) return;
    setAssigningStudentId(studentId);
    try {
      const res = await fetch('/api/v1/registrar/sections/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ studentId, sectionId }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        toast.success('Student section assignment saved.');
        await refreshAll();
      } else {
        toast.error(`${extractApiError(json, 'Failed to assign section')}`);
      }
    } finally {
      setAssigningStudentId(null);
    }
  };

  const handleWithdrawConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawStudentTarget || withdrawReason.trim().length < 3 || withdrawing) return;
    setWithdrawing(true);
    try {
      const res = await fetch(
        `/api/v1/registrar/students/${encodeURIComponent(withdrawStudentTarget.id)}/withdraw`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            withdrawalDate: withdrawDate,
            reason: withdrawReason.trim(),
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        toast.success(
          `Student ${withdrawStudentTarget.fullName} (${withdrawStudentTarget.studentCode}) withdrawn while preserving full academic history.`,
        );
        setWithdrawStudentTarget(null);
        setWithdrawReason('');
        await refreshAll();
      } else {
        toast.error(`${extractApiError(json, 'Failed to withdraw student')}`);
      }
    } finally {
      setWithdrawing(false);
    }
  };

  const pendingVerificationQueue = useMemo(
    () => readyApplications.filter((a) => a.status === 'PaymentVerified'),
    [readyApplications],
  );
  const rosterStudents = roster?.students ?? [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => setEnrollModalState({ mode: 'DIRECT', applicant: null })}
              className="bg-stitch-primary hover:bg-stitch-primary-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 shadow-xs"
            >
              <PlusCircle className="w-4 h-4 text-stitch-gold" />
              <span>Register New Student</span>
            </Button>

            <Button
              variant="outline"
              onClick={() => setExcelModalOpen(true)}
              className="border-stitch-border text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Bulk Excel Import</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadRegistrarData(false, true)}
              disabled={isLoading}
              className="text-xs flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>

            <Link href="/registrar/transcripts">
              <Button
                variant="outline"
                className="border-stitch-border text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5"
              >
                <Award className="w-4 h-4 text-stitch-gold-700" />
                <span>Transcripts</span>
              </Button>
            </Link>

            <Link href="/registrar/progression">
              <Button
                variant="outline"
                className="border-stitch-border text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5"
              >
                <GraduationCap className="w-4 h-4 text-[#0B1843]" />
                <span>Promotion &amp; Re-registration</span>
              </Button>
            </Link>
          </div>
        }
      />

      {/* Credential Provisioning Confirmation Card (NO plaintext password stored/displayed!) */}
      {enrollmentResult && (
        <Card className="p-5 bg-emerald-50/70 border-2 border-emerald-400 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200 pb-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-emerald-950 font-extrabold text-base font-heading">
                  <Sparkles className="w-5 h-5 text-emerald-600" />
                  <span>Student Registration &amp; Account Confirmation</span>
                </div>
                <Badge variant="verified" className="bg-emerald-600 text-white font-bold text-[10px] px-2 py-0.5">
                  <CheckCircle className="w-3 h-3 mr-1 inline" /> {enrollmentResult.registrationStatus || 'Registration Completed'}
                </Badge>
                <Badge variant="verified" className="bg-emerald-700 text-white font-bold text-[10px] px-2 py-0.5">
                  {enrollmentResult.accountProvisioningStatus || 'Student Account Created'}
                </Badge>
                {enrollmentResult.emailSent ? (
                  <Badge variant="verified" className="bg-emerald-700 text-white font-bold text-[10px] px-2 py-0.5">
                    <Mail className="w-3 h-3 mr-1 inline" /> {enrollmentResult.credentialsDeliveryStatus || 'Credentials Sent'}
                  </Badge>
                ) : (
                  <Badge variant="warning" className="bg-amber-600 text-white font-bold text-[10px] px-2 py-0.5">
                    <AlertTriangle className="w-3 h-3 mr-1 inline" /> {enrollmentResult.credentialsDeliveryStatus || 'Credential Delivery Failed'}
                  </Badge>
                )}
                <Badge variant="warning" className="bg-amber-100 text-amber-900 font-bold text-[10px] px-2 py-0.5">
                  {enrollmentResult.studentActivationStatus || 'Awaiting First Login'}
                </Badge>
              </div>
              <p className="text-xs text-emerald-900">
                Official enrollment confirmed for <strong>{enrollmentResult.fullName}</strong> in{' '}
                <strong>{enrollmentResult.grade} ({enrollmentResult.section})</strong>.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEnrollmentResult(null)} className="text-xs">
              Close Confirmation
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 block">Student Name:</span>
              <span className="font-bold text-slate-900">{enrollmentResult.fullName}</span>
            </div>
            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 block">Permanent Student ID:</span>
              <span className="font-mono font-bold text-emerald-900">{enrollmentResult.studentId}</span>
            </div>
            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Login Username:</span>
                <button
                  type="button"
                  onClick={handleCopyUsername}
                  className="text-[11px] font-bold text-[#0B1843] inline-flex items-center gap-1"
                >
                  {copiedUsername ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedUsername ? 'Copied' : 'Copy'}
                </button>
              </div>
              <span className="font-mono font-bold text-slate-900 block">{enrollmentResult.username}</span>
            </div>
            <div className="p-3 bg-white rounded-xl border border-emerald-200">
              <span className="text-slate-500 block">Credential Security Policy:</span>
              <span className="font-semibold text-emerald-900 block">
                Mode: {enrollmentResult.accountManagementMode || 'Self'} · {enrollmentResult.accountStatus || 'Active'}
              </span>
            </div>
          </div>

          {enrollmentResult.guardianResult && (
            <div className="p-3 bg-white rounded-xl border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <strong className="text-slate-900">
                  Linked Guardian ({enrollmentResult.guardianResult.guardian?.fullName}):
                </strong>{' '}
                <span className="font-mono">{enrollmentResult.guardianResult.guardian?.username}</span> ·{' '}
                {enrollmentResult.guardianResult.guardian?.email} (
                {enrollmentResult.guardianResult.link?.verificationStatus || 'Pending'})
              </div>
              <span
                className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                  enrollmentResult.guardianResult.emailSent
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {enrollmentResult.guardianResult.emailSent
                  ? 'Guardian Activation Email Sent'
                  : `Guardian Email: ${enrollmentResult.guardianResult.emailStatus || 'CHECK_SMTP'}`}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200 text-xs">
            <span className={enrollmentResult.emailSent === false ? 'text-amber-900 font-medium' : 'text-emerald-900'}>
              {enrollmentResult.emailSent === false
                ? `Student account created, but email delivery failed for ${enrollmentResult.recipientEmail}${enrollmentResult.emailError ? ` (${enrollmentResult.emailError})` : ''}. Check the address, then use Resend Portal Email.`
                : `The sign-in details were handed to the mail server for ${enrollmentResult.recipientEmail}. The student chooses a new password at first sign-in.`}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={isResending}
              onClick={() => void handleResendCredentials(enrollmentResult.studentId || enrollmentResult.username)}
            >
              <Mail className="w-3.5 h-3.5 mr-1" />
              {isResending ? 'Sending...' : 'Resend Portal Email'}
            </Button>
          </div>
        </Card>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('PENDING_ENROLLMENTS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'PENDING_ENROLLMENTS'
              ? 'bg-[#0B1843] text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <FileCheck className="w-4 h-4" />
          <span>Ready for Registration ({pendingVerificationQueue.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ROSTER')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'ROSTER'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Students {studentCounts ? `(${studentCounts.active} Active / ${studentCounts.total} Total)` : ''}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('STRUCTURE')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'STRUCTURE'
              ? 'bg-[#0B1843] text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>School Academic Structure</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('RETURNING')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'RETURNING'
              ? 'bg-[#0B1843] text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>Withdrawn &amp; Returning Students</span>
        </button>
      </div>

      {/* TAB 1: PENDING REGISTRATIONS (PaymentVerified) */}
      {activeTab === 'PENDING_ENROLLMENTS' && (
        <Card className="p-6 bg-white border-stitch-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 font-heading">
                <FileCheck className="w-4 h-4 text-stitch-gold-700" />
                Applications ready for registration
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Applications verified by Admissions and Finance. Choose the grade, section and subjects to register the student. This creates the student ID and sends the sign-in details.
              </p>
            </div>
            <Badge variant="neutral" className="bg-sky-50 text-sky-800 border-sky-300 text-xs">
              {pendingVerificationQueue.length} Ready to Register
            </Badge>
          </div>

          <div className="mt-4 overflow-x-auto">
            {pendingVerificationQueue.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No verified applications currently awaiting Registrar enrollment.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-3">Application No.</th>
                    <th className="py-2.5 px-3">Candidate Name</th>
                    <th className="py-2.5 px-3">Pathway &amp; Grade</th>
                    <th className="py-2.5 px-3">Finance Receipt</th>
                    <th className="py-2.5 px-3">Registration Fees</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingVerificationQueue.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                        {app.applicationNumber}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">{app.studentName}</span>
                        <span className="text-[10px] text-slate-400">{app.email || app.phone}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-800 block">{app.gradeLevel}</span>
                        <span className="text-[10px] text-slate-500">{app.pathway} Student</span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {app.payments?.[0]?.receiptNumber || 'VERIFIED'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {app.registrationFees ? (
                          <span
                            className={`font-semibold px-2 py-0.5 rounded border ${
                              app.registrationFees.outstandingEtb > 0
                                ? 'text-amber-800 bg-amber-50 border-amber-200'
                                : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            }`}
                            title={`${app.registrationFees.invoiceNumber} · total ${app.registrationFees.totalEtb.toLocaleString()} ETB`}
                          >
                            {app.registrationFees.outstandingEtb > 0
                              ? `${app.registrationFees.outstandingEtb.toLocaleString()} ETB due`
                              : 'Paid'}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500">None invoiced</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Link
                            href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <FolderOpen className="w-3 h-3" /> Open Dossier
                          </Link>
                          <Button
                            size="sm"
                            onClick={() => setEnrollModalState({ mode: 'APPLICANT', applicant: app })}
                            disabled={(app.registrationFees?.outstandingEtb ?? 0) > 0}
                            title={
                              (app.registrationFees?.outstandingEtb ?? 0) > 0
                                ? 'Registration fees must be paid (or exempted by Finance) before registration.'
                                : undefined
                            }
                            className="bg-[#0B1843] hover:bg-[#07102E] text-white text-xs font-semibold px-3 py-1"
                          >
                            <Key className="w-3.5 h-3.5 mr-1" /> Register student
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}

      {/* TAB 2: OFFICIAL STUDENT ROSTER */}
      {activeTab === 'ROSTER' && (
        <Card className="p-6 bg-white border-stitch-border space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              Student registration
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, name, email..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 w-48"
                />
              </div>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="p-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Years</option>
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
                className="p-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Grades</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="p-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Sections</option>
                {sections
                  .filter((s) => gradeFilter === 'ALL' || s.gradeId === gradeFilter)
                  .map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="p-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Withdrawn">Withdrawn</option>
              </select>
              <select
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="p-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="ALL">Self &amp; Guardian</option>
                <option value="Self">Self Mode</option>
                <option value="Guardian">Guardian Mode</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="py-2.5 px-3">Student ID</th>
                  <th className="py-2.5 px-3">Name &amp; Username</th>
                  <th className="py-2.5 px-3">Grade / Section</th>
                  <th className="py-2.5 px-3">Status &amp; Email</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rosterStudents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      {rosterError ? 'The students could not be loaded.' : roster ? 'No registered students found matching criteria.' : 'Loading students…'}
                    </td>
                  </tr>
                ) : (
                  rosterStudents.map((st) => {
                    const gradeSecs = sections.filter(
                      (s) => !st.latestEnrollment?.gradeId || s.gradeId === st.latestEnrollment.gradeId,
                    );
                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3 font-mono font-bold text-[#0B1843]">{st.studentCode}</td>
                        <td className="py-3 px-3">
                          <span className="font-bold text-slate-900 block">{st.fullName}</span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {st.username} · {st.email}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-semibold text-slate-800 block">
                            {st.latestEnrollment?.gradeName || 'Unassigned'} ({st.latestEnrollment?.academicYear || ''})
                          </span>
                          <select
                            value={st.latestEnrollment?.sectionId || ''}
                            disabled={assigningStudentId === st.id}
                            onChange={(e) => void handleAssignSection(st.id, e.target.value)}
                            className="mt-1 text-[11px] p-1 rounded border border-slate-300 bg-white disabled:opacity-50"
                          >
                            <option value="">Assign Section...</option>
                            {gradeSecs.map((sec) => (
                              <option key={sec.id} value={sec.id}>
                                {sec.name} ({sec.occupied}/{sec.capacity})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold inline-block ${
                              st.lifecycleStatus === 'Withdrawn'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {st.lifecycleStatus}
                          </span>
                          <span className="text-[10px] text-slate-500 block mt-0.5">
                            Credentials: {st.credentialsDeliveryStatus || (st.emailSent === true ? 'Credentials Sent' : st.emailSent === false ? 'Retry Needed' : 'Unknown')}
                          </span>
                          <span className="text-[10px] text-slate-500 block mt-0.5">
                            Activation: {st.studentActivationStatus || (st.mustChangePassword ? 'Awaiting First Login' : 'Student Activated')}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setProfileStudent(st)}
                              className="text-[11px]"
                            >
                              <Eye className="w-3 h-3 mr-1" /> Profile
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEditStudent(st)}
                              className="text-[11px]"
                            >
                              <Edit3 className="w-3 h-3 mr-1" /> Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setAddYearStudent(st)}
                              className="text-[11px]"
                            >
                              <CalendarPlus className="w-3 h-3 mr-1" /> + Year
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setRecordsStudentId(st.id)}
                              className="text-[11px]"
                            >
                              <Award className="w-3 h-3 mr-1" /> Records
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isResending}
                              onClick={() => void handleResendCredentials(st.studentCode)}
                              className="text-[11px]"
                            >
                              <Mail className="w-3 h-3 mr-1" /> Resend Email
                            </Button>
                            {st.lifecycleStatus !== 'Withdrawn' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setWithdrawStudentTarget(st)}
                                className="text-[11px] text-rose-700 border-rose-200 hover:bg-rose-50"
                              >
                                <UserX className="w-3 h-3 mr-1" /> Withdraw
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {roster && roster.total > ROSTER_PAGE_SIZE && (
            <Pager page={rosterPage} pages={Math.ceil(roster.total / ROSTER_PAGE_SIZE)} total={roster.total} pageSize={ROSTER_PAGE_SIZE} onPage={setRosterPage} />
          )}
        </Card>
      )}

      {/* TAB 3: SCHOOL ACADEMIC STRUCTURE */}
      {activeTab === 'STRUCTURE' && (
        <AcademicStructurePanel
          years={years}
          grades={grades}
          sections={sections}
          streams={streams}
          departments={departments}
          subjects={subjects}
          curricula={curricula}
          onRefresh={() => refreshAll()}
          onNotice={notify}
        />
      )}

      {/* TAB 4: WITHDRAWN & RETURNING STUDENTS */}
      {activeTab === 'RETURNING' && (
        <ReturningAndWithdrawnPanel
          years={years}
          grades={grades}
          sections={sections}
          streams={streams}
          onNotice={notify}
          onRefreshRoster={() => refreshAll()}
        />
      )}

      {/* Modals */}
      {enrollModalState && (
        <EnrollmentRegistrationModal
          mode={enrollModalState.mode}
          applicant={enrollModalState.applicant}
          years={years}
          grades={grades}
          sections={sections}
          streams={streams}
          curricula={curricula}
          onClose={() => setEnrollModalState(null)}
          onSuccess={(res) => {
            setEnrollmentResult(res);
            setEnrollModalState(null);
            void refreshAll();
          }}
        />
      )}

      {excelModalOpen && (
        <ExcelImportModal
          onClose={() => setExcelModalOpen(false)}
          onImported={async (msg) => {
            notify(msg);
            await refreshAll();
          }}
        />
      )}

      {recordsStudentId && (
        <StudentRecordsModal
          studentIdOrCode={recordsStudentId}
          years={years}
          grades={grades}
          onClose={() => setRecordsStudentId(null)}
          onSaved={() => refreshAll()}
        />
      )}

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
            notify(msg);
            void refreshAll();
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
            notify(msg);
            void refreshAll();
          }}
        />
      )}

      {withdrawStudentTarget && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleWithdrawConfirm}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900">
              Withdraw Student ({withdrawStudentTarget.studentCode})
            </h3>
            <p className="text-slate-600">
              All historical enrollment and numerical academic records for{' '}
              <strong>{withdrawStudentTarget.fullName}</strong> remain permanently preserved.
            </p>
            <div>
              <label className="font-bold block mb-1">Withdrawal Date</label>
              <input
                type="date"
                required
                value={withdrawDate}
                onChange={(e) => setWithdrawDate(e.target.value)}
                className="w-full p-2 rounded border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Mandatory Withdrawal Reason</label>
              <textarea
                rows={3}
                required
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
                placeholder="e.g. Family relocation to Bahir Dar..."
                className="w-full p-2 rounded border border-slate-300"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={withdrawing} onClick={() => setWithdrawStudentTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={withdrawing} className="bg-rose-600 text-white font-bold disabled:opacity-50">
                {withdrawing ? 'Withdrawing...' : 'Confirm Withdrawal'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
