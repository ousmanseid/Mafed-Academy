'use client';

import { sectionLabel } from '@/lib/display-text';
import { promptDialog } from '@/components/ui/confirm-dialog';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { showThenRefresh } from '@/lib/client-cache';
import { CheckCircle2, ClipboardList, Eye, Plus, RefreshCw, Send, Trash2, Undo2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { toast } from '@/lib/toast';
import { ConsolidatedResultsView } from '@/components/academics/consolidated-results-view';
import { ResultRegister } from '@/components/academics/result-register';
import { ClassYearResults } from '@/components/academics/year-results-table';
import {
  AssessmentSetEditor,
  assessmentShares,
  describeAssessments,
  type AssessmentCategory,
} from '@/components/registrar/exam-assessments';
import { MarkEntryPeriodsPanel, type EntryWindowView } from '@/components/registrar/mark-entry-periods';

interface SetupData {
  academicYearId: string | null;
  terms: Array<{ id: string; name: string; semester: string | null }>;
  grades: Array<{ id: string; name: string }>;
  subjectsByGrade: Record<string, Array<{ id: string; code: string; name: string; semesters: string[] }>>;
  examinations: Array<{
    id: string;
    name: string;
    status: string;
    gradeId: string;
    termId: string;
    semester: string | null;
    examWindowStart: string;
    examWindowEnd: string;
    assessments?: AssessmentCategory[];
    entryWindows?: EntryWindowView[];
    components: Array<{ id: string; subjectId: string; name: string; maxScore: number | string; weightPercent: number | string }>;
  }>;
}

interface PackageSubject {
  subjectId: string;
  subjectName: string;
  subjectCode: string | null;
  registeredStudents: number;
  markSubmissionId: string | null;
  status: string;
  teacherName: string | null;
  studentLines: number;
  approvals: Array<{ approvalStage: string; decision: string; comments: string | null; createdAt: string }>;
}

interface PackagesData {
  examinations: Array<{
    examinationId: string;
    name: string;
    status: string;
    gradeId: string;
    gradeName: string | null;
    semester: string | null;
    sections: Array<{
      sectionId: string;
      sectionName: string;
      subjects: PackageSubject[];
      readyToPublish: boolean;
      published: { versionNo: number; publishedAt: string } | null;
    }>;
  }>;
}

const NEXT_STATUS: Record<string, { to: string; label: string } | undefined> = {
  Draft: { to: 'Active', label: 'Open for mark entry' },
  Active: { to: 'Completed', label: 'Mark as completed' },
  Completed: { to: 'Closed', label: 'Close examination' },
};

const STATUS_STYLE: Record<string, string> = {
  NotSubmitted: 'bg-slate-100 text-slate-600',
  Draft: 'bg-slate-100 text-slate-700',
  Submitted: 'bg-sky-100 text-sky-800',
  ReturnedToTeacher: 'bg-rose-100 text-rose-800',
  SubjectApproved: 'bg-indigo-100 text-indigo-800',
  ReturnedToDeptHead: 'bg-amber-100 text-amber-900',
  GradeApproved: 'bg-emerald-100 text-emerald-800',
  Published: 'bg-[#0B1843] text-white',
};

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    throw new Error(json?.error?.message || json?.message || `Request failed (${res.status})`);
  }
  return json;
}

export default function RegistrarResultsPage() {
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [packages, setPackages] = useState<PackagesData | null>(null);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [activeTab, setActiveTab] = useState<'register' | 'unified' | 'setup' | 'packages'>('register');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<{ id: string; data: any } | null>(null);

  const [form, setForm] = useState({ termId: '', gradeId: '', name: '', examWindowStart: '', examWindowEnd: '' });
  const [newAssessments, setNewAssessments] = useState<AssessmentCategory[]>(['test', 'assignment', 'final']);
  const [comp, setComp] = useState({ subjectId: '', name: '', maxScore: '' });
  const [presetTest, setPresetTest] = useState('20');

  const load = useCallback(async () => {
    try {
      // Each half appears when its own answer arrives; neither waits for the other.
      const [s, p] = await Promise.all([
        showThenRefresh<any>(
          '/api/v1/registrar/examinations',
          (body) => {
            const setupData: SetupData | null = body?.data ?? body ?? null;
            if (!setupData?.examinations) return;
            setSetup(setupData);
            setSelectedExamId((prev) => prev || setupData.examinations[0]?.id || '');
            setLoading(false);
          },
          { fresh: true },
        ),
        showThenRefresh<any>(
          '/api/v1/registrar/results/packages',
          (body) => {
            const pkgData: PackagesData | null = body?.data ?? body ?? null;
            if (pkgData?.examinations) setPackages(pkgData);
          },
          { fresh: true },
        ),
      ]);
      if (!s.ok || !p.ok) throw new Error('read failed');
    } catch {
      toast.error('Could not load examinations', { description: 'Check the connection and press Refresh.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useRealtimeSync(['academics', 'results', 'registrar'], () => void load());

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const exam = setup?.examinations.find((e) => e.id === selectedExamId) ?? null;
  const examPackages = packages?.examinations.find((e) => e.examinationId === selectedExamId) ?? null;
  const gradeName = (id: string) => setup?.grades.find((g) => g.id === id)?.name ?? '';
  const subjects = exam ? setup?.subjectsByGrade?.[exam.gradeId] ?? [] : [];
  const active: AssessmentCategory[] = useMemo(() => exam?.assessments ?? ['test', 'assignment', 'final'], [exam]);
  const shares = assessmentShares(active);
  const splitTestAssignment = active.includes('test') && active.includes('assignment');
  // The preset split starts even for each examination (Test 20 / Assignment 20 beside a Final of 60).
  useEffect(() => setPresetTest(String(shares.sharedMax / 2)), [exam?.id, shares.sharedMax]);
  const weightBySubject = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of exam?.components ?? []) m.set(c.subjectId, (m.get(c.subjectId) ?? 0) + Number(c.maxScore));
    return m;
  }, [exam]);

  const input = 'p-2 rounded border border-slate-300 text-xs bg-white';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <ClipboardList className="w-4 h-4" /> Mark Submission
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">Academic Results</h1>
          <p className="text-xs text-slate-500 mt-1">
            Teacher → Department Head → Head of Grade → Registrar. Results reach students only when the Registrar publishes Head-of-Grade-approved packages.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} className="text-xs self-start">
          <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Review complete Head-of-Grade-approved class results in one unified table before publishing to students, manage examination assessments & mark-entry periods, or return an incorrect package to the Department Head."
      />

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { key: 'register', label: 'Result register' },
          { key: 'unified', label: 'Approve and publish' },
          { key: 'setup', label: 'Examinations and mark entry periods' },
          { key: 'packages', label: 'Test, assignment and final marks' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key as typeof activeTab)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              activeTab === t.key
                ? 'bg-[#0B1843] text-white border-[#0B1843]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'register' && <ResultRegister mode="registrar" />}

      {activeTab === 'unified' && setup && setup.grades.length > 0 && <ClassYearResults mode="registrar" grades={setup.grades} />}

      {activeTab === 'packages' && setup && setup.grades.length > 0 && <ConsolidatedResultsView mode="registrar" grades={setup.grades} />}

      {!['unified', 'register'].includes(activeTab) && !loading && !setup?.academicYearId && (
        <Card className="p-6 text-xs text-slate-600">No active academic year. Activate an academic year before configuring examinations.</Card>
      )}

      {(activeTab === 'setup' || activeTab === 'packages') && setup?.academicYearId && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 p-4 space-y-4 text-xs">
            <h2 className="font-bold text-slate-900 text-sm">Examinations</h2>
            <div className="space-y-1.5 max-h-80 overflow-y-auto">
              {setup.examinations.length === 0 && <p className="text-slate-500">No examinations yet for this academic year.</p>}
              {setup.examinations.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setSelectedExamId(e.id)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-colors ${selectedExamId === e.id ? 'border-[#0C1840] bg-[#0C1840]/5 ring-1 ring-[#0C1840]' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{e.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{e.status}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {gradeName(e.gradeId)} · {e.semester || 'Semester not mapped'} · {String(e.examWindowStart).slice(0, 10)} → {String(e.examWindowEnd).slice(0, 10)}
                  </div>
                </button>
              ))}
            </div>

            <form
              className="space-y-2 border-t border-slate-100 pt-3"
              onSubmit={(ev) => {
                ev.preventDefault();
                void run(
                  () => send('/api/v1/registrar/examinations', 'POST', { ...form, assessments: newAssessments, academicYearId: setup.academicYearId }),
                  `Examination "${form.name}" created as Draft.`,
                ).then(() => setForm({ termId: '', gradeId: '', name: '', examWindowStart: '', examWindowEnd: '' }));
              }}
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> New examination</h3>
              {setup.terms.length === 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 space-y-2 text-[11px] text-amber-950">
                  <p>No semester terms exist for the active academic year yet. Add Semester 1 and Semester 2 first so examinations and teacher assignments can run.</p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => send(`/api/v1/academics/years/${setup.academicYearId}?action=semesters`, 'POST', { action: 'semesters' }),
                        'Added Semester 1 and Semester 2 for the active academic year.',
                      )
                    }
                    className="bg-[#0B1843] text-white text-[11px] font-bold"
                  >
                    <Plus className="w-3 h-3 mr-1" /> Add Semester 1 &amp; Semester 2
                  </Button>
                </div>
              )}
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name, e.g. Semester 1 Final Examination" className={`${input} w-full`} />
              <div className="grid grid-cols-2 gap-2">
                <select required value={form.termId} onChange={(e) => setForm({ ...form, termId: e.target.value })} className={input}>
                  <option value="">Term…</option>
                  {setup.terms.map((t) => (
                    <option key={t.id} value={t.id} disabled={!t.semester}>{t.name}{t.semester ? ` (${t.semester})` : ' (unmapped)'}</option>
                  ))}
                </select>
                <select required value={form.gradeId} onChange={(e) => setForm({ ...form, gradeId: e.target.value })} className={input}>
                  <option value="">Grade…</option>
                  {setup.grades.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
                <label className="space-y-0.5"><span className="text-[10px] text-slate-500">Window start</span>
                  <input required type="date" value={form.examWindowStart} onChange={(e) => setForm({ ...form, examWindowStart: e.target.value })} className={`${input} w-full`} />
                </label>
                <label className="space-y-0.5"><span className="text-[10px] text-slate-500">Window end</span>
                  <input required type="date" value={form.examWindowEnd} onChange={(e) => setForm({ ...form, examWindowEnd: e.target.value })} className={`${input} w-full`} />
                </label>
              </div>
              <div className="space-y-1">
                <span className="text-[10px] text-slate-500">Assessments</span>
                <div className="flex flex-wrap gap-3">
                  {(['test', 'assignment', 'final'] as AssessmentCategory[]).map((c) => (
                    <label key={c} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newAssessments.includes(c)}
                        onChange={(e) =>
                          setNewAssessments((prev) =>
                            (['test', 'assignment', 'final'] as AssessmentCategory[]).filter((o) => (o === c ? e.target.checked : prev.includes(o))),
                          )
                        }
                      />
                      {c === 'test' ? 'Test' : c === 'assignment' ? 'Assignment' : 'Final Examination'}
                    </label>
                  ))}
                </div>
                <p className="text-[10px] text-slate-500">{newAssessments.length ? describeAssessments(newAssessments) : 'Choose at least one assessment.'}</p>
              </div>
              <Button type="submit" disabled={busy || newAssessments.length === 0} className="w-full bg-[#0B1843] text-white text-xs font-bold">Create examination</Button>
            </form>
          </Card>

          <div className="lg:col-span-7 space-y-6">
            {activeTab === 'setup' && exam && (
              <Card className="p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-slate-900 text-sm">{exam.name} — assessment components</h2>
                  {NEXT_STATUS[exam.status] && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => send(`/api/v1/registrar/examinations/${exam.id}/status`, 'PATCH', { status: NEXT_STATUS[exam.status]!.to }),
                          `${exam.name} is now ${NEXT_STATUS[exam.status]!.to}.`,
                        )
                      }
                      className="text-xs"
                    >
                      {NEXT_STATUS[exam.status]!.label}
                    </Button>
                  )}
                </div>
                <AssessmentSetEditor examId={exam.id} status={exam.status} assessments={active} onChanged={() => void load()} />
                {exam.status === 'Draft' && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                    This examination is <strong>Draft</strong> — teachers cannot enter or submit marks until you click <strong>Open for mark entry</strong> and set the mark-entry periods below.
                  </div>
                )}
                {['Draft', 'Active'].includes(exam.status) && subjects.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                    {splitTestAssignment ? (
                      <>
                        <div className="text-[11px] text-slate-700">
                          <span className="font-bold text-slate-900">Set up every subject:</span>{' '}
                          Test + Assignment (= {shares.sharedMax}){active.includes('final') ? ` + Final Examination (${shares.finalMax})` : ''} for subjects not yet configured.
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="text-[10px] font-bold text-slate-600">Test</label>
                          <input
                            type="number"
                            min={1}
                            max={shares.sharedMax - 1}
                            value={presetTest}
                            onChange={(e) => setPresetTest(e.target.value)}
                            className="w-14 px-2 py-1 rounded border border-slate-300 bg-white text-xs font-mono"
                          />
                          <span className="text-[10px] text-slate-500 font-mono">
                            / Assign {shares.sharedMax - (Number(presetTest) || shares.sharedMax / 2)}{active.includes('final') ? ` / Final ${shares.finalMax}` : ''}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || !(Number(presetTest) > 0 && Number(presetTest) < shares.sharedMax)}
                            onClick={() => {
                              const testMax = Number(presetTest) || shares.sharedMax / 2;
                              const assignmentMax = shares.sharedMax - testMax;
                              void run(
                                () =>
                                  send('/api/v1/registrar/examinations/components/preset', 'POST', {
                                    examinationId: exam.id,
                                    testMax,
                                    assignmentMax,
                                  }),
                                `Set up Test (${testMax}) + Assignment (${assignmentMax})${active.includes('final') ? ` + Final Examination (${shares.finalMax})` : ''} for every unconfigured subject.`,
                              );
                            }}
                            className="bg-[#0B1843] text-white text-[11px] font-bold"
                          >
                            Apply Preset to All
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-[11px] text-slate-700">
                          <span className="font-bold text-slate-900">Set up every subject:</span> {describeAssessments(active)}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => send('/api/v1/registrar/examinations/components/preset', 'POST', { examinationId: exam.id }),
                              `Set up ${describeAssessments(active)} for every unconfigured subject.`,
                            )
                          }
                          className="bg-[#0B1843] text-white text-[11px] font-bold"
                        >
                          Apply Preset to All
                        </Button>
                      </>
                    )}
                  </div>
                )}
                <table className="w-full">
                  <thead className="text-[10px] uppercase text-slate-500">
                    <tr><th className="text-left py-1">Subject</th><th className="text-left py-1">Components</th><th className="text-right py-1">Total marks</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subjects.length === 0 && (
                      <tr><td colSpan={3} className="py-2 text-slate-500">No curriculum subjects for {gradeName(exam.gradeId)} this year.</td></tr>
                    )}
                    {subjects.map((s) => {
                      const comps = exam.components.filter((c) => c.subjectId === s.id);
                      const total = weightBySubject.get(s.id) ?? 0;
                      return (
                        <tr key={s.id}>
                          <td className="py-1.5 font-semibold">{s.name} <span className="font-mono text-slate-400">{s.code}</span></td>
                          <td className="py-1.5">
                            <div className="flex flex-wrap gap-1">
                              {comps.length === 0 && <span className="text-slate-400">None</span>}
                              {comps.map((c) => (
                                <span key={c.id} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100">
                                  {c.name} · {Number(c.maxScore)}
                                  {exam.status === 'Draft' && (
                                    <button
                                      type="button"
                                      aria-label={`Delete ${c.name}`}
                                      onClick={() => void run(() => send(`/api/v1/registrar/examinations/components/${c.id}`, 'DELETE'), `Removed ${c.name}.`)}
                                      className="text-rose-600"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className={`py-1.5 text-right font-mono font-bold ${total === 100 ? 'text-emerald-700' : 'text-amber-700'}`}>{total} / 100</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {['Draft', 'Active'].includes(exam.status) && subjects.length > 0 && (
                  <form
                    className="grid grid-cols-2 sm:grid-cols-5 gap-2 border-t border-slate-100 pt-3"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      void run(
                        () =>
                          send('/api/v1/registrar/examinations/components', 'POST', {
                            examinationId: exam.id,
                            subjectId: comp.subjectId,
                            name: comp.name,
                            maxScore: comp.name === 'Final Examination' ? shares.finalMax : Number(comp.maxScore),
                          }),
                        `Added ${comp.name}.`,
                      ).then(() => setComp({ ...comp, name: '', maxScore: '' }));
                    }}
                  >
                    <select required value={comp.subjectId} onChange={(e) => setComp({ ...comp, subjectId: e.target.value })} className={input}>
                      <option value="">Subject…</option>
                      {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <select
                      required
                      value={comp.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        // Test and Assignment share 40 marks: the second one takes exactly what is left.
                        const other = exam.components.find(
                          (c) => c.subjectId === comp.subjectId && ['Test', 'Assignment'].includes(c.name) && c.name !== name,
                        );
                        const lone = active.filter((c) => c !== 'final').length === 1;
                        const maxScore =
                          name === 'Final Examination'
                            ? String(shares.finalMax)
                            : other
                              ? String(shares.sharedMax - Number(other.maxScore))
                              : lone
                                ? String(shares.sharedMax)
                                : '';
                        setComp({ ...comp, name, maxScore });
                      }}
                      className={input}
                    >
                      <option value="">Component…</option>
                      {(['Test', 'Assignment', 'Final Examination'] as const)
                        .filter((n) => active.includes(n === 'Test' ? 'test' : n === 'Assignment' ? 'assignment' : 'final'))
                        .map((n) => {
                          const taken = exam.components.some((c) => c.subjectId === comp.subjectId && c.name === n);
                          return <option key={n} value={n} disabled={taken}>{n}{n === 'Final Examination' ? ` (${shares.finalMax})` : ''}</option>;
                        })}
                    </select>
                    <input
                      required
                      type="number"
                      min="1"
                      max={comp.name === 'Final Examination' ? shares.finalMax : shares.sharedMax}
                      value={comp.maxScore}
                      disabled={
                        comp.name === 'Final Examination' ||
                        active.filter((c) => c !== 'final').length === 1 ||
                        exam.components.some(
                          (c) => c.subjectId === comp.subjectId && ['Test', 'Assignment'].includes(c.name) && c.name !== comp.name,
                        )
                      }
                      onChange={(e) => setComp({ ...comp, maxScore: e.target.value })}
                      placeholder="Out of (marks)"
                      className={`${input} sm:col-span-2`}
                    />
                    <Button type="submit" disabled={busy} className="bg-[#0B1843] text-white text-xs font-bold">Add</Button>
                  </form>
                )}
              </Card>
            )}

            {activeTab === 'setup' && exam && (
              <Card className="p-4 text-xs">
                <MarkEntryPeriodsPanel
                  examId={exam.id}
                  examName={exam.name}
                  status={exam.status}
                  windows={exam.entryWindows ?? []}
                  onSaved={() => void load()}
                />
              </Card>
            )}

            {activeTab === 'packages' && exam && (
              <Card className="p-4 space-y-3 text-xs">
                <h2 className="font-bold text-slate-900 text-sm">Mark Submission Approval &amp; Publication — {exam.name}</h2>
                {!examPackages || examPackages.sections.length === 0 ? (
                  <p className="text-slate-500">No sections have registered courses for this examination&apos;s semester yet.</p>
                ) : (
                  examPackages.sections.map((sec) => (
                    <div key={sec.sectionId} className="rounded-xl border border-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2">
                        <span className="font-bold text-slate-800">
                          {sectionLabel(sec.sectionName)}
                          {sec.published && <span className="ml-2 font-normal text-slate-500">Published v{sec.published.versionNo} · {String(sec.published.publishedAt).slice(0, 10)}</span>}
                        </span>
                        <Button
                          size="sm"
                          disabled={busy || !sec.readyToPublish}
                          title={sec.readyToPublish ? 'Publish approved results to students' : 'Every subject must be approved by the Head of Grade first'}
                          onClick={() =>
                            void run(
                              () => send('/api/v1/registrar/transcripts/publish', 'POST', { examinationId: exam.id, gradeId: exam.gradeId, sectionId: sec.sectionId }),
                              `Results for ${sectionLabel(sec.sectionName)} published to students and parents.`,
                            )
                          }
                          className="bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5 mr-1" /> Approve &amp; publish
                        </Button>
                      </div>
                      <table className="w-full">
                        <thead className="text-[10px] uppercase text-slate-500">
                          <tr>
                            <th className="text-left px-3 py-1">Subject</th>
                            <th className="text-left py-1">Teacher</th>
                            <th className="text-right py-1">Students</th>
                            <th className="text-left py-1 pl-3">Status</th>
                            <th className="text-right px-3 py-1">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {sec.subjects.map((s) => {
                            const lastReturn = [...s.approvals].reverse().find((a) => a.decision === 'Returned');
                            return (
                              <React.Fragment key={s.subjectId}>
                                <tr>
                                  <td className="px-3 py-1.5 font-semibold">{s.subjectName}</td>
                                  <td className="py-1.5">{s.teacherName || <span className="text-slate-400">—</span>}</td>
                                  <td className="py-1.5 text-right font-mono">{s.studentLines}/{s.registeredStudents}</td>
                                  <td className="py-1.5 pl-3">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${STATUS_STYLE[s.status] || 'bg-slate-100'}`}>{s.status}</span>
                                    {lastReturn?.comments && s.status.startsWith('Returned') && (
                                      <div className="text-[10px] text-amber-800 mt-0.5">“{lastReturn.comments}”</div>
                                    )}
                                  </td>
                                  <td className="px-3 py-1.5 text-right space-x-1 whitespace-nowrap">
                                    {s.markSubmissionId && (
                                      <button
                                        type="button"
                                        className="inline-flex items-center gap-0.5 text-[#0B1843] font-bold"
                                        onClick={async () => {
                                          if (lines?.id === s.markSubmissionId) return setLines(null);
                                          const r = await fetch(`/api/v1/registrar/results/packages/${s.markSubmissionId}/lines`, { credentials: 'include' });
                                          const j = await r.json().catch(() => null);
                                          setLines({ id: s.markSubmissionId!, data: j?.data ?? j });
                                        }}
                                      >
                                        <Eye className="w-3.5 h-3.5" /> Marks
                                      </button>
                                    )}
                                    {s.status === 'GradeApproved' && s.markSubmissionId && (
                                      <button
                                        type="button"
                                        className="inline-flex items-center gap-0.5 text-rose-700 font-bold"
                                        onClick={async () => {
                                          const reason = await promptDialog({
                                            title: `Return ${s.subjectName}?`,
                                            message: `The marks of section ${sec.sectionName} go back to the Department Head.`,
                                            label: 'Reason',
                                            required: true,
                                            minLength: 5,
                                            confirmLabel: 'Return marks',
                                          });
                                          if (!reason || reason.trim().length < 5) return;
                                          void run(
                                            () => send('/api/v1/registrar/results/return', 'POST', { markSubmissionId: s.markSubmissionId, comments: reason.trim() }),
                                            `${s.subjectName} returned to the Department Head.`,
                                          );
                                        }}
                                      >
                                        <Undo2 className="w-3.5 h-3.5" /> Return
                                      </button>
                                    )}
                                    {s.status === 'Published' && <CheckCircle2 className="inline w-3.5 h-3.5 text-emerald-600" />}
                                  </td>
                                </tr>
                                {lines?.id === s.markSubmissionId && (
                                  <tr>
                                    <td colSpan={5} className="px-3 pb-3">
                                      <div className="rounded-lg border border-slate-200 bg-white max-h-64 overflow-y-auto">
                                        <table className="w-full text-[11px]">
                                          <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                                            <tr>
                                              <th className="px-2 py-1 text-left">Student ID</th>
                                              <th className="py-1 text-left">Student Name</th>
                                              <th className="py-1 text-left">Components (Test / Assignment / Final)</th>
                                              <th className="px-2 py-1 text-right">Total / 100</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {(lines.data?.lines ?? []).map((l: any) => (
                                              <tr key={l.studentEnrollmentId}>
                                                <td className="px-2 py-1 font-mono text-[#0B1843]">{l.studentCode}</td>
                                                <td className="py-1">{l.studentName}</td>
                                                <td className="py-1 text-slate-600">
                                                  {l.componentBreakdown
                                                    ? Object.values(l.componentBreakdown as Record<string, { name?: string; rawScore?: number; maxScore?: number }>)
                                                      .map((b) => `${b.name || 'Comp'}: ${b.rawScore ?? 0}/${b.maxScore ?? 100}`)
                                                      .join(' · ')
                                                    : '—'}
                                                </td>
                                                <td className="px-2 py-1 text-right font-mono font-bold">{l.score}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))
                )}
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
