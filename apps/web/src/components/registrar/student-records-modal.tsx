'use client';

import { readable } from '@/lib/display-text';
import { showThenRefresh } from '@/lib/client-cache';
import { toast } from '@/lib/toast';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Plus,
  Award,
  RefreshCw,
  UserCheck,
  Search,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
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
  SectionDto,
  StreamDto,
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

export function ReturningAndWithdrawnPanel({
  years,
  grades,
  sections,
  streams,
  onNotice,
  onRefreshRoster,
}: {
  years: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  onNotice: (msg: string) => void;
  onRefreshRoster: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [reactivatingStudent, setReactivatingStudent] = useState<any | null>(null);
  const [targetYearId, setTargetYearId] = useState(years.find((y) => y.isCurrent)?.id || years[0]?.id || '');
  const [targetGradeId, setTargetGradeId] = useState(grades[0]?.id || '');
  const [targetSectionId, setTargetSectionId] = useState('');
  const [targetStreamId, setTargetStreamId] = useState('');
  const [remarks, setRemarks] = useState('');

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/v1/registrar/returning/withdrawn?q=${encodeURIComponent(query.trim())}`,
        { credentials: 'include' },
      );
      const json = await res.json().catch(() => null);
      if (res.ok && Array.isArray(json?.data)) {
        setMatches(json.data);
      } else {
        onNotice(`Error: ${extractApiError(json, 'The students could not be searched.')}`);
      }
    } catch {
      onNotice('Error: The students could not be searched. Check the connection and try again.');
    } finally {
      setIsSearching(false);
    }
  };

  React.useEffect(() => {
    void handleSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const targetGrade = grades.find((g) => g.id === targetGradeId);
  const availSections = sections.filter(
    (s) => s.isActive && (!targetYearId || s.academicYearId === targetYearId) && (!targetGradeId || s.gradeId === targetGradeId),
  );

  const [reactivating, setReactivating] = useState(false);
  const handleReactivate = async () => {
    if (!reactivatingStudent || reactivating) return;
    setReactivating(true);
    try {
      await reactivate();
    } catch {
      onNotice('Error: The student could not be reactivated. Check the connection and try again.');
    } finally {
      setReactivating(false);
    }
  };
  const reactivate = async () => {
    const res = await fetch('/api/v1/registrar/returning/reactivate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        studentId: reactivatingStudent.id,
        targetAcademicYearId: targetYearId,
        targetGradeId,
        targetSectionId: targetSectionId || availSections[0]?.id || undefined,
        targetStreamId: targetGrade?.requiresStream ? targetStreamId || undefined : undefined,
        remarks: remarks.trim() || 'Student reactivated.',
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      onNotice(`Error: ${extractApiError(json, 'Could not reactivate student')}`);
      return;
    }
    onNotice(
      `Student ${reactivatingStudent.fullName} (${reactivatingStudent.studentCode}) reactivated.`,
    );
    setReactivatingStudent(null);
    await handleSearch();
    await onRefreshRoster();
  };

  return (
    <Card className="p-6 bg-white border-slate-200 space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900 font-serif flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[#0B1843]" />
          Withdrawn &amp; Returning Student Search &amp; Reactivation
        </h3>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Student ID, name, email or phone"
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300"
          />
        </div>
        <Button type="submit" disabled={isSearching} className="bg-[#0B1843] text-white font-bold">
          {isSearching ? 'Searching...' : 'Search'}
        </Button>
      </form>

      <div className="space-y-2.5">
        {matches.length === 0 ? (
          <p className="text-slate-500 italic py-4">No matching withdrawn or prior students found.</p>
        ) : (
          matches.map((st) => (
            <div
              key={st.id}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-[#0B1843]">{st.studentCode}</span>
                  <span className="font-bold text-slate-900 text-sm">{st.fullName}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${st.currentLifecycleStatus === 'Withdrawn'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                      }`}
                  >
                    {readable(st.currentLifecycleStatus)}
                  </span>
                </div>
                {st.withdrawalReason && (
                  <p className="text-[11px] text-amber-900 mt-1">
                    Withdrawal ({st.withdrawalDate ? new Date(st.withdrawalDate).toLocaleDateString() : 'Recorded'}):{' '}
                    {st.withdrawalReason}
                  </p>
                )}
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setReactivatingStudent(st);
                  setRemarks('');
                }}
                className="bg-[#0B1843] text-white font-bold text-xs shrink-0"
              >
                Reactivate &amp; Assign Grade/Section
              </Button>
            </div>
          ))
        )}
      </div>

      {reactivatingStudent && (
        <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-300 space-y-3">
          <div className="flex justify-between items-center">
            <span className="font-bold text-emerald-950">
              Reactivating {reactivatingStudent.fullName} ({reactivatingStudent.studentCode})
            </span>
            <button onClick={() => setReactivatingStudent(null)} className="font-bold text-slate-500">✕</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select aria-label="Academic year"
              value={targetYearId}
              onChange={(e) => setTargetYearId(e.target.value)}
              className="p-2 rounded border border-slate-300 bg-white"
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            <select
              aria-label="Auto-assign active section"
              value={targetGradeId}
              onChange={(e) => setTargetGradeId(e.target.value)}
              className="p-2 rounded border border-slate-300 bg-white"
            >
              {grades.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
            <select
              aria-label="Auto-assign active section"
              value={targetSectionId || availSections[0]?.id || ''}
              onChange={(e) => setTargetSectionId(e.target.value)}
              className="p-2 rounded border border-slate-300 bg-white"
            >
              <option value="">Auto-assign active section</option>
              {availSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.occupied}/{s.capacity})
                </option>
              ))}
            </select>
          </div>
          {targetGrade?.requiresStream && (
            <select
              aria-label="-- Select Stream --"
              value={targetStreamId}
              onChange={(e) => setTargetStreamId(e.target.value)}
              className="w-full p-2 rounded border border-slate-300 bg-white"
            >
              <option value="">-- Select Stream --</option>
              {streams.map((st) => (
                <option key={st.id} value={st.id}>{st.name}</option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Reactivation notes..."
            className="w-full p-2 rounded border border-slate-300 bg-white"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setReactivatingStudent(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={reactivating} onClick={() => void handleReactivate()} className="bg-[#0B1843] text-white font-bold">
              {reactivating ? 'Saving…' : 'Confirm Reactivation'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
