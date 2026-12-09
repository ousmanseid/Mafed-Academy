'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  CheckCircle,
  Key,
  FolderOpen,
  RefreshCw,
  PlusCircle,
  FileSpreadsheet,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, getCachedSnapshot, invalidateClientCache } from '@/lib/client-cache';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  CurriculumItemDto,
  ReadyApplicationRow,
  RegistrarStudentRow,
} from '@/components/registrar/types';
import {
  EnrollmentRegistrationModal,
  ExcelImportModal,
} from '@/components/registrar/enrollment-and-import-panels';

export default function RegistrarAdmissionsPage() {
  const [readyApplications, setReadyApplications] = useState<ReadyApplicationRow[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.readyApplications || [];
  });
  const [students, setStudents] = useState<RegistrarStudentRow[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.students || [];
  });
  const [years, setYears] = useState<AcademicYearDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.academicYears || [];
  });
  const [grades, setGrades] = useState<GradeDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.grades || [];
  });
  const [sections, setSections] = useState<SectionDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.sections || [];
  });
  const [streams, setStreams] = useState<StreamDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.streams || [];
  });
  const [curricula, setCurricula] = useState<CurriculumItemDto[]>(() => {
    return getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.curricula || [];
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(
    () => !getCachedSnapshot<any>('/api/v1/registrar/enrollments')?.success,
  );
  const [modalState, setModalState] = useState<{
    mode: 'APPLICANT' | 'DIRECT';
    applicant?: ReadyApplicationRow | null;
  } | null>(null);
  const [excelModalOpen, setExcelModalOpen] = useState(false);

  const loadQueue = useCallback(async (silent = false, force = false) => {
    if (!silent) setIsLoading(true);
    try {
      if (force) invalidateClientCache('/api/v1/registrar/enrollments');
      const { ok, data: json } = await cachedJsonFetch<any>('/api/v1/registrar/enrollments', {
        ttlMs: 15_000,
        force,
      });
      if (ok && json?.success) {
        setReadyApplications(json.readyApplications || []);
        setStudents(json.students || []);
        setYears(json.academicYears || []);
        setGrades(json.grades || []);
        setSections(json.sections || []);
        setStreams(json.streams || []);
        setCurricula(json.curricula || []);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useRealtimeSync(['registrar', 'finance', 'admissions'], () => void loadQueue(true, true));

  const awaiting = readyApplications.filter((a) => a.status === 'PaymentVerified');
  const enrolled = readyApplications.filter((a) => a.status === 'Enrolled');

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>Admissions Intake &amp; Matriculation Gate · IC-01, BR-002</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Admissions Intake &amp; Scholar Matriculation
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Register Finance-verified applicants, perform direct registration, or import student cohorts via Excel
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => setModalState({ mode: 'DIRECT', applicant: null })}
            className="bg-[#0B1843] text-white text-xs font-bold"
          >
            <PlusCircle className="w-4 h-4 mr-1" /> Direct Register
          </Button>
          <Button variant="outline" onClick={() => setExcelModalOpen(true)} className="text-xs font-bold">
            <FileSpreadsheet className="w-4 h-4 mr-1 text-emerald-700" /> Excel Import
          </Button>
          <Link
            href="/registrar/schools"
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Previous School List
          </Link>
          <Button variant="outline" size="sm" onClick={() => void loadQueue(false, true)} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Sole institutional authority to assign class sections, courses, and permanent MAFED Student IDs."
      />

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" /> {notice}
          </span>
          <button onClick={() => setNotice(null)} className="font-bold">Dismiss</button>
        </div>
      )}

      <Card className="p-6 bg-white border-stitch-border space-y-4 text-xs">
        <h3 className="text-sm font-bold text-slate-900">
          Verified Queue Awaiting Registration ({awaiting.length})
        </h3>
        {awaiting.length === 0 ? (
          <p className="text-slate-400 italic py-4">No applications currently awaiting Registrar confirmation.</p>
        ) : (
          <div className="space-y-2.5">
            {awaiting.map((app) => (
              <div
                key={app.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <span className="font-mono font-bold text-[#0B1843]">{app.applicationNumber}</span>
                  <span className="font-bold text-slate-900 ml-2">{app.studentName}</span>
                  <span className="text-slate-500 block">
                    {app.pathway} Student · {app.gradeLevel} · Receipt: {app.payments?.[0]?.receiptNumber || 'VERIFIED'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/admissions/applications/${encodeURIComponent(app.applicationNumber)}`}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-700 inline-flex items-center gap-1"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Open Dossier
                  </Link>
                  <Button
                    size="sm"
                    onClick={() => setModalState({ mode: 'APPLICANT', applicant: app })}
                    className="bg-[#0B1843] text-white font-bold"
                  >
                    <Key className="w-3.5 h-3.5 mr-1" /> Confirm Registration
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {enrolled.length > 0 && (
        <Card className="p-6 bg-white border-stitch-border space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900">Completed Registrations ({enrolled.length})</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {enrolled.map((app) => (
              <div key={app.id} className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 flex justify-between">
                <div>
                  <span className="font-bold text-slate-900 block">{app.studentName}</span>
                  <span className="font-mono text-[11px] text-emerald-800">{app.applicationNumber} · {app.gradeLevel}</span>
                </div>
                <span className="text-[11px] font-bold text-emerald-900">Enrolled</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {modalState && (
        <EnrollmentRegistrationModal
          mode={modalState.mode}
          applicant={modalState.applicant}
          existingStudents={students}
          years={years}
          grades={grades}
          sections={sections}
          streams={streams}
          curricula={curricula}
          onClose={() => setModalState(null)}
          onSuccess={(res) => {
            const guardianNote = res.guardianResult
              ? res.guardianResult.emailSent
                ? ` Guardian activation email sent to ${res.guardianResult.guardian?.email}.`
                : ` Guardian linked (${res.guardianResult.link?.verificationStatus || 'Pending'}); email status: ${res.guardianResult.emailStatus}.`
              : '';
            setNotice(
              `${res.registrationStatus || 'Registration Completed'} for ${res.fullName} (Student ID: ${res.studentId}, Mode: ${res.accountManagementMode || 'Self'}, Username: ${res.username}). ${res.credentialsDeliveryStatus || (res.emailSent ? 'Credentials Sent' : 'Credential Delivery Failed')} (${res.recipientEmail}${res.emailError ? `; ${res.emailError}` : ''}).${guardianNote}`,
            );
            setModalState(null);
            invalidateClientCache('/api/v1/registrar/');
            void loadQueue(true, true);
          }}
        />
      )}

      {excelModalOpen && (
        <ExcelImportModal
          onClose={() => setExcelModalOpen(false)}
          onImported={async (msg) => {
            setNotice(msg);
            invalidateClientCache('/api/v1/registrar/');
            await loadQueue(true, true);
          }}
        />
      )}
    </div>
  );
}
