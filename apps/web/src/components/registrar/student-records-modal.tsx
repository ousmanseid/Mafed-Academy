'use client';

import { showThenRefresh } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AcademicHistoryList,
  HistoryRequirementsList,
  useEntriesOutsideYearTable,
  useStudentAcademicHistory,
  type HistoryEntry,
} from '@/components/academics/academic-record-views';
import { StudentYearResultsView, useStudentYearResults } from '@/components/academics/year-results-table';
import { PreviousRecordsEditor } from './previous-records-editor';
import {
  AcademicYearDto,
  GradeDto,
  StudentHistoryResponse,
  extractApiError,
} from './types';

export function StudentRecordsModal({
  studentIdOrCode,
  years,
  grades,
  onClose,
  onSaved,
}: {
  studentIdOrCode: string;
  years: AcademicYearDto[];
  grades: GradeDto[];
  onClose?: () => void;
  onSaved?: () => Promise<void>;
}) {
  const [history, setHistory] = useState<StudentHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);


  const loadHistory = useCallback(async () => {
    if (!studentIdOrCode) return;
    setIsLoading(true);
    try {
      const result = await showThenRefresh<any>(
        `/api/v1/registrar/students/${encodeURIComponent(studentIdOrCode)}/records`,
        (json) => json?.data && setHistory(json.data),
        { fresh: true },
      );
      if (!result.ok) toast.error(result.error || 'The student record could not be loaded.', { id: 'student-history' });
    } finally {
      setIsLoading(false);
    }
  }, [studentIdOrCode]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);


  const resolvedStudentId =
    history?.student?.id ||
    (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentIdOrCode)
      ? studentIdOrCode
      : null);

  const inner = (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <span className="font-mono text-xs font-bold text-[#0B1843]">
            {history?.student.studentCode || studentIdOrCode}
          </span>
          <h3 className="text-lg font-bold text-slate-900 font-serif">
            Academic records — {history?.student.fullName || 'Loading...'}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <Button aria-label="Refresh" variant="outline" size="sm" onClick={() => void loadHistory()}>
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          {onClose && (
            <button aria-label="Close" onClick={onClose} className="text-slate-500 hover:text-slate-700 p-1">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {resolvedStudentId && (
        <RegistrarHistorySection
          studentId={resolvedStudentId}
          grades={grades}
          onChanged={async () => {
            await Promise.all([loadHistory(), onSaved?.()]);
          }}
        />
      )}
      {isLoading && !history && <p className="text-xs text-slate-500 py-4">Loading academic records…</p>}
    </div>
  );

  if (!onClose) return inner;

  return (
    <div className="fixed inset-0 bg-slate-900/65 z-50 flex items-center justify-center p-4 backdrop-blur-xs" data-dialog role="dialog" aria-modal="true" aria-label="Academic results">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl border border-slate-200">
        {inner}
      </div>
    </div>
  );
}

/**
 * Semester results, the previous academic history (one Grade 8 Ministry card), which history the
 * student's admission requires, the admission semester and the registrar's editor (add or edit), all refreshed
 * together after a change.
 */
function RegistrarHistorySection({
  studentId,
  onChanged,
}: {
  studentId: string;
  grades?: GradeDto[];
  onChanged: (notice: string) => Promise<void>;
}) {
  const { history, requirements, plan, error, isLoading, reload } = useStudentAcademicHistory(studentId);
  const results = useStudentYearResults(studentId);
  const elsewhere = useEntriesOutsideYearTable(history, results.data?.years, true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editing, setEditing] = useState<HistoryEntry | null>(null);
  const [savingSemester, setSavingSemester] = useState(false);

  const remove = async (entry: HistoryEntry) => {
    const ids = entry.recordIds ?? [];
    if (ids.length === 0) return;
    const what = entry.isMinistryExam ? 'the Grade 8 Ministry examination result' : `the ${entry.gradeName} ${entry.academicYear} report card`;
    if (!(await confirmDialog({ title: 'Remove this record?', message: `This removes ${what}. The removal is recorded in the audit log.`, confirmLabel: 'Remove record', tone: 'danger' }))) return;
    setActionError(null);
    const responses = await Promise.all(
      ids.map(async (id) => {
        const res = await fetch(
          `/api/v1/registrar/students/${encodeURIComponent(studentId)}/previous-records/${encodeURIComponent(id)}`,
          {
            method: 'DELETE',
            credentials: 'include',
          },
        );
        if (res.ok) return null;
        const json = await res.json().catch(() => null);
        return extractApiError(json, 'Could not remove the record');
      }),
    );
    const firstError = responses.find(Boolean);
    if (firstError) {
      setActionError(firstError);
    }
    if (editing?.key === entry.key) setEditing(null);
    await Promise.all([reload(), results.reload(), onChanged(`Removed ${what}.`)]);
  };

  const setAdmissionSemester = async (semester: 1 | 2) => {
    if (plan?.admissionSemester === semester && plan.admissionSemesterSource === 'Recorded') return;
    setSavingSemester(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/registrar/students/${encodeURIComponent(studentId)}/admission-semester`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ semester }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setActionError(extractApiError(json, 'Could not save the admission semester'));
        return;
      }
      await Promise.all([reload(), results.reload(), onChanged(`Admission semester recorded: Semester ${semester}.`)]);
    } finally {
      setSavingSemester(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Academic results</h3>
        <StudentYearResultsView studentId={studentId} results={results} />
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">Previous Academic History</h3>
          {plan && plan.entryGrade !== null && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]" data-testid="admission-semester">
              <span className="text-slate-500">
                Joined MAFED in Grade {plan.entryGrade}
                {plan.entryAcademicYear ? ` (${plan.entryAcademicYear})` : ''}, semester:
              </span>
              {([1, 2] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={savingSemester}
                  onClick={() => void setAdmissionSemester(n)}
                  aria-pressed={plan.admissionSemester === n}
                  className={`px-2 py-0.5 rounded-full border font-bold ${plan.admissionSemester === n ? 'bg-[#0B1843] text-white border-[#0B1843]' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-500'
                    }`}
                >
                  Semester {n}
                </button>
              ))}
              {plan.admissionSemesterSource === 'Derived' && <span className="text-slate-500">(from the enrollment date)</span>}
            </div>
          )}
        </div>
        <HistoryRequirementsList items={requirements} />
        {error && <p className="text-xs text-rose-700">{error}</p>}
        {actionError && <p className="text-xs text-rose-700">{actionError}</p>}
        <AcademicHistoryList
          entries={elsewhere}
          isLoading={isLoading}
          onDelete={(e) => void remove(e)}
          onEdit={(e) => setEditing(e)}
        />
      </section>
      <PreviousRecordsEditor
        studentId={studentId}
        plan={plan}
        editing={editing}
        onCancelEdit={() => setEditing(null)}
        onSaved={async (text) => {
          setEditing(null);
          await Promise.all([reload(), results.reload(), onChanged(text || 'Previous academic history saved.')]);
        }}
      />
    </div>
  );
}
