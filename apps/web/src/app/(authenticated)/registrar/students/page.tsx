'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRightLeft, CalendarPlus, Edit3, Eye, FileText, Mail, Printer, QrCode, RefreshCw, ShieldCheck, UserX } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FilterBar, useFilters } from '@/components/ui/filter-bar';
import { RowMenu } from '@/components/ui/row-menu';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { OutcomeBadge } from '@/components/academics/outcome-badge';
import { Pager } from '@/components/academics/result-register';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { cachedJsonFetch, expireClientCache, getCachedSnapshot, invalidateClientCache, showThenRefresh } from '@/lib/client-cache';
import { readable, yearLabel } from '@/lib/display-text';
import { toast } from '@/lib/toast';
import {
  AcademicYearDto,
  CurriculumItemDto,
  GradeDto,
  RosterStudentRow,
  SectionDto,
  StreamDto,
  extractApiError,
} from '@/components/registrar/types';
import { StudentRecordsModal } from '@/components/registrar/student-records-modal';
import { AddAcademicYearModal, EditStudentModal, StudentProfileModal } from '@/components/registrar/student-management-modals';

const API = '/api/v1/registrar/students';
const CATALOG_URL = `${API}?view=catalog`;

interface RosterPage {
  success: boolean;
  students: RosterStudentRow[];
  total: number;
  page: number;
  pageSize: number;
  academicYears: AcademicYearDto[];
  grades: GradeDto[];
  sections: Array<{ id: string; name: string; academicYearId: string; gradeId: string; grade?: { name: string } }>;
}

interface Catalog {
  academicYears: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  curricula: CurriculumItemDto[];
}

type Dialog = { kind: 'profile' | 'edit' | 'year' | 'records'; student: RosterStudentRow };

const STATUS_STYLE: Record<string, string> = {
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Repeating: 'bg-amber-50 text-amber-900 border-amber-200',
  Withdrawn: 'bg-rose-50 text-rose-800 border-rose-200',
  Completed: 'bg-sky-50 text-sky-800 border-sky-200',
};

const START = { search: '', year: '', grade: '', section: '', outcome: '', status: '', type: '', semester: '', account: '' };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

export default function RegistrarStudentsPage() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const filters = useFilters(START, () => setPage(1));
  const f = filters.applied;
  const [data, setData] = useState<RosterPage | null>(() => getCachedSnapshot<RosterPage>(`${API}?view=roster&page=1&pageSize=25`) ?? null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const seq = useRef(0);

  const url = useMemo(() => {
    const q = new URLSearchParams({ view: 'roster', page: String(page), pageSize: '25' });
    const add = (key: string, value: string) => value && q.set(key, value);
    add('q', f.search.trim());
    add('academicYearId', f.year);
    add('gradeId', f.grade);
    add('sectionId', f.section);
    add('outcome', f.outcome);
    add('registrationStatus', f.status);
    add('pathway', f.type);
    add('semester', f.semester);
    add('accountManagementMode', f.account);
    return `${API}?${q}`;
  }, [f, page]);

  const load = useCallback(async (force = false) => {
    const mine = ++seq.current;
    if (force) expireClientCache(API);
    const res = await showThenRefresh<RosterPage>(
      url,
      (json) => {
        if (mine !== seq.current || !json?.success) return; // a later search or filter has priority
        setData(json);
        setLoading(false);
      },
      { ttlMs: 15_000, force, fallbackError: 'The student list could not be loaded.' },
    );
    if (mine !== seq.current) return;
    setError(res.ok ? null : res.error || 'The student list could not be loaded.');
    setLoading(false);
  }, [url]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  useRealtimeSync(['registrar', 'students', 'parents', 'results'], () => void load(true));

  const open = async (kind: Dialog['kind'], student: RosterStudentRow) => {
    setDialog({ kind, student });
    // Years, sections and curricula are only needed by these two forms.
    if ((kind === 'year' || kind === 'records') && !catalog) {
      const res = await cachedJsonFetch<any>(CATALOG_URL, { ttlMs: 60_000 });
      if (res.ok && res.data?.success) setCatalog(res.data);
      else {
        toast.error('Years and sections could not be loaded.');
        setDialog(null);
      }
    }
  };

  const send = async (student: RosterStudentRow, path: string, payload: object, fallback: string) => {
    setBusy(student.id);
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        toast.error(extractApiError(json, fallback));
        return null;
      }
      invalidateClientCache('/api/v1/registrar/');
      void load(true);
      return json ?? {};
    } catch {
      toast.error('The server could not be reached. Nothing was confirmed.');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const withdraw = async (student: RosterStudentRow) => {
    const reason = await promptDialog({
      title: `Withdraw ${student.fullName}?`,
      message: 'The student leaves the active class lists. Their academic and payment history is kept.',
      label: 'Reason for withdrawal',
      required: true,
      minLength: 3,
      confirmLabel: 'Withdraw student',
      tone: 'danger',
    });
    if (reason === null) return;
    const done = await send(
      student,
      `${API}/${encodeURIComponent(student.id)}/withdraw`,
      { withdrawalDate: new Date().toISOString().slice(0, 10), reason: reason.trim() },
      'The student could not be withdrawn.',
    );
    if (done) toast.success(`${student.fullName} is withdrawn.`);
  };

  const resend = async (student: RosterStudentRow) => {
    const sure = await confirmDialog({
      title: 'Send the sign-in email again?',
      message: `New sign-in details will be sent to ${student.email || 'the address on file'}.`,
      confirmLabel: 'Send email',
    });
    if (!sure) return;
    const json = await send(student, '/api/v1/registrar/resend-credentials', { identifier: student.studentCode }, 'The email could not be sent.');
    if (!json) return;
    if (json.emailSent ?? json.data?.emailSent) toast.success(`Email sent to ${student.fullName}.`);
    else toast.warning(`The email to ${student.fullName} was not sent. ${json.emailError || 'Check the email settings.'}`);
  };

  const sections = (data?.sections ?? []).filter((s) => (!filters.values.year || s.academicYearId === filters.values.year) && (!filters.values.grade || s.gradeId === filters.values.grade));
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const closeAnd = (message?: string) => {
    setDialog(null);
    if (message) toast.success(message);
    invalidateClientCache('/api/v1/registrar/');
    void load(true);
  };
  const student = dialog?.student;

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Student roster</h1>
          <p className="text-sm text-slate-500 mt-1">Every student with their class, enrollment and result of the year.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-print-hide>
          <Link href="/registrar/sections"><Button variant="outline" size="sm" className="text-xs"><ArrowRightLeft className="w-3.5 h-3.5 mr-1.5" /> Sections</Button></Link>
          <Link href="/registrar/guardians"><Button variant="outline" size="sm" className="text-xs"><ShieldCheck className="w-3.5 h-3.5 mr-1.5" /> Guardians</Button></Link>
          <Link href="/registrar/id-cards"><Button variant="outline" size="sm" className="text-xs"><QrCode className="w-3.5 h-3.5 mr-1.5" /> ID cards</Button></Link>
          <Button variant="outline" size="sm" onClick={() => { setLoading(true); void load(true); }} className="text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      <FilterBar
        filters={filters}
        resultCount={data?.total}
        fields={[
          { id: 'search', type: 'search', label: 'Search', placeholder: 'Name, student ID, email or phone' },
          { id: 'year', type: 'select', label: 'Academic year', options: (data?.academicYears ?? []).map((y) => ({ value: y.id, label: y.name })) },
          { id: 'grade', type: 'select', label: 'Grade', options: (data?.grades ?? []).map((g) => ({ value: g.id, label: g.name })) },
          { id: 'section', type: 'select', label: 'Section', options: sections.map((s) => ({ value: s.id, label: filters.values.grade ? s.name : `${s.name} (${s.grade?.name ?? ''})` })) },
          { id: 'outcome', type: 'select', label: 'Result', options: ['Pass', 'Fail', 'Pending'].map((v) => ({ value: v, label: v })) },
          { id: 'status', type: 'select', label: 'Status', options: [['Active', 'Active'], ['Repeating', 'Repeating'], ['Completed', 'Completed'], ['Withdrawn', 'Withdrawn'], ['TransferredOut', 'Transferred out']].map(([value, label]) => ({ value: value!, label: label! })) },
          { id: 'type', type: 'select', label: 'Student type', options: [['New', 'New'], ['Transfer', 'Transfer'], ['Returning', 'Returning'], ['Direct', 'Registered directly']].map(([value, label]) => ({ value: value!, label: label! })) },
          { id: 'semester', type: 'select', label: 'Semester', options: [{ value: 'Semester 1', label: 'First Semester' }, { value: 'Semester 2', label: 'Second Semester' }] },
          { id: 'account', type: 'select', label: 'Account used by', options: [{ value: 'Self', label: 'Student' }, { value: 'Guardian', label: 'Guardian' }] },
        ]}
      />

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <Card className="bg-white border-slate-200 overflow-hidden">
        <div className={`overflow-x-auto transition-opacity ${loading && data ? 'opacity-60' : ''}`} aria-busy={loading}>
          <table className="w-full text-left text-sm" data-testid="student-roster">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                {['Student', 'Student ID', 'Grade', 'Section', 'Academic year', 'Enrollment', 'Result'].map((h) => (
                  <th key={h} scope="col" className="px-3 py-3 font-semibold whitespace-nowrap">{h}</th>
                ))}
                <th scope="col" className="px-3 py-3 text-right font-semibold" data-print-hide>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(!data || data.students.length === 0) && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-slate-500">
                    {loading ? 'Loading students…' : filters.active ? 'No student matches these filters.' : 'No students are registered yet.'}
                  </td>
                </tr>
              )}
              {data?.students.map((st) => {
                const e = st.rosterEnrollment ?? st.latestEnrollment;
                const status = st.lifecycleStatus === 'Withdrawn' ? 'Withdrawn' : e?.status ?? st.lifecycleStatus;
                return (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0B1843]/10 text-xs font-bold text-[#0B1843]">{initials(st.fullName)}</span>
                        <span className="min-w-0 max-w-[210px]">
                          <button type="button" onClick={() => void open('profile', st)} className="block text-left font-semibold text-slate-900 hover:underline">{st.fullName}</button>
                          <span className="block truncate text-xs text-slate-500">{st.email}</span>
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700">{st.studentCode}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700">{e?.gradeName ?? '—'}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700">{e?.sectionName ?? '—'}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700">{yearLabel(e?.academicYearName || e?.academicYear) || '—'}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[status] ?? 'bg-slate-50 text-slate-700 border-slate-200'}`}>{readable(status)}</span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <OutcomeBadge outcome={st.resultOutcome} />
                      {st.resultOutcome !== 'Pending' && st.annualAverage !== null && <span className="ml-2 text-xs tabular-nums text-slate-500">{st.annualAverage}%</span>}
                    </td>
                    <td className="px-3 py-3 text-right" data-print-hide>
                      <RowMenu
                        label={`Actions for ${st.fullName}`}
                        items={[
                          { label: 'View profile', icon: Eye, onSelect: () => void open('profile', st) },
                          { label: 'Edit student', icon: Edit3, onSelect: () => void open('edit', st) },
                          { label: 'Add to next year', icon: CalendarPlus, onSelect: () => void open('year', st) },
                          { label: 'View records', icon: FileText, onSelect: () => void open('records', st) },
                          { label: 'Print transcript', icon: Printer, onSelect: () => router.push(`/registrar/transcripts/${st.id}`) },
                          { label: 'Guardians', icon: ShieldCheck, onSelect: () => router.push(`/registrar/guardians?q=${encodeURIComponent(st.studentCode)}`) },
                          { label: 'ID card', icon: QrCode, onSelect: () => router.push(`/registrar/id-cards?q=${encodeURIComponent(st.studentCode)}`) },
                          { label: busy === st.id ? 'Working…' : 'Resend email', icon: Mail, disabled: busy !== null, onSelect: () => void resend(st) },
                          ...(st.lifecycleStatus !== 'Withdrawn'
                            ? [{ label: 'Withdraw', icon: UserX, danger: true, disabled: busy !== null, onSelect: () => void withdraw(st) }]
                            : []),
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && data.total > 0 && (
          <div className="border-t border-slate-200 px-4 py-3">
            <Pager page={data.page} pages={pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </div>
        )}
      </Card>

      {student && dialog.kind === 'profile' && (
        <StudentProfileModal
          student={student}
          onClose={() => setDialog(null)}
          onOpenEdit={() => void open('edit', student)}
          onOpenRecords={() => void open('records', student)}
          onOpenAddYear={() => void open('year', student)}
        />
      )}
      {student && dialog.kind === 'edit' && <EditStudentModal student={student} onClose={() => setDialog(null)} onSuccess={closeAnd} />}
      {student && dialog.kind === 'year' && catalog && (
        <AddAcademicYearModal
          student={student}
          years={catalog.academicYears}
          grades={catalog.grades}
          sections={catalog.sections}
          streams={catalog.streams}
          curricula={catalog.curricula}
          onClose={() => setDialog(null)}
          onSuccess={closeAnd}
        />
      )}
      {student && dialog.kind === 'records' && catalog && (
        <StudentRecordsModal
          studentIdOrCode={student.id}
          years={catalog.academicYears}
          grades={catalog.grades}
          onClose={() => setDialog(null)}
          onSaved={() => load(true)}
        />
      )}
      {dialog && (dialog.kind === 'year' || dialog.kind === 'records') && !catalog && (
        <div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40">
          <span className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-lg">Opening…</span>
        </div>
      )}
    </div>
  );
}
