'use client';

import { sectionLabel, readable } from '@/lib/display-text';
import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Layers,
  BookOpen,
  Plus,
  CheckCircle2,
  Power,
  Star,
  Trash2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { nextAcademicYear } from '@/lib/next-academic-year';
import { isEnrollmentGradeNumber } from '@mafed/shared';
import { Button } from '@/components/ui/button';
import { confirmDialog, promptDialog } from '@/components/ui/confirm-dialog';
import { GradeCourseCatalog } from './grade-course-catalog';
import { CourseManagementPanel } from './course-management-panel';
import {
  AcademicYearDto,
  GradeDto,
  SectionDto,
  StreamDto,
  DepartmentDto,
  SubjectDto,
  CurriculumItemDto,
  extractApiError,
} from './types';

interface YearDeletionPlan {
  canDelete: boolean;
  reasons: string[];
  sections: number;
  courses: number;
  students: Array<{ studentCode: string; studentName: string; from: string; backTo: string | null; backToYear: string | null }>;
}

interface AcademicStructurePanelProps {
  years: AcademicYearDto[];
  grades: GradeDto[];
  sections: SectionDto[];
  streams: StreamDto[];
  departments: DepartmentDto[];
  subjects: SubjectDto[];
  curricula: CurriculumItemDto[];
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
}

export function AcademicStructurePanel({
  years,
  grades: allGrades,
  sections,
  streams,
  departments,
  subjects,
  onRefresh,
  onNotice,
}: AcademicStructurePanelProps) {
  const [subTab, setSubTab] = useState<'YEARS' | 'GRADES_SECTIONS' | 'SUBJECTS_CURRICULUM'>('YEARS');
  const [busy, setBusy] = useState(false);

  // Academic Year Form
  const suggested = nextAcademicYear(years);
  const [yearCode, setYearCode] = useState(suggested.code);
  const [yearName, setYearName] = useState(suggested.name);
  const [yearStart, setYearStart] = useState(suggested.start);
  const [yearEnd, setYearEnd] = useState(suggested.end);
  const [makeCurrentYear, setMakeCurrentYear] = useState(false);
  // When the years arrive, or one was just created, the form moves on to the next one.
  useEffect(() => {
    setYearCode(suggested.code);
    setYearName(suggested.name);
    setYearStart(suggested.start);
    setYearEnd(suggested.end);
  }, [suggested.code, suggested.name, suggested.start, suggested.end]);

  // Grade Form
  // High school only: Grades 9–12 are the only enrollment grades (older grade rows are kept inactive for history).
  const grades = allGrades.filter((g) => isEnrollmentGradeNumber(Number(g.gradeNumber)));
  const [gradeNumber, setGradeNumber] = useState(9);
  const [gradeName, setGradeName] = useState('Grade 9');
  const [requiresStream, setRequiresStream] = useState(false);

  // Section Form
  const [secYearId, setSecYearId] = useState(years.find((y) => y.isCurrent)?.id || years[0]?.id || '');
  const [secGradeId, setSecGradeId] = useState(grades[0]?.id || '');
  const [secStreamId, setSecStreamId] = useState('');
  const [secName, setSecName] = useState('Section A');
  const [secCapacity, setSecCapacity] = useState(40);


  const selectedSecGrade = grades.find((g) => g.id === secGradeId);

  const runApi = async (url: string, method: string, body: any, successMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        credentials: 'include',
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        onNotice(`Error: ${extractApiError(json, 'Request failed')}`);
        return false;
      }
      onNotice(successMsg);
      await onRefresh();
      return true;
    } catch (err: any) {
      onNotice(`Error: ${err?.message || 'Network failure'}`);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Shows what goes and which students return to their old grade, then deletes the year for good. */
  const deleteYear = async (y: AcademicYearDto) => {
    setBusy(true);
    const plan = await fetch(`/api/v1/academics/years/${y.id}`, { credentials: 'include', cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || json?.success === false) throw new Error(extractApiError(json, 'Request failed'));
        return (json?.data ?? json) as YearDeletionPlan;
      })
      .catch((err: Error) => {
        onNotice(`Error: ${err.message || 'Network failure'}`);
        return null;
      })
      .finally(() => setBusy(false));
    if (!plan) return;
    if (!plan.canDelete) {
      await confirmDialog({ title: `${y.name} cannot be deleted`, message: plan.reasons.join('\n\n'), confirmLabel: 'OK', cancelLabel: 'Close' });
      return;
    }
    const count = plan.students.length;
    const typed = await promptDialog({
      title: `Delete ${y.name} from the whole system?`,
      message: (
        <>
          This removes the year with its {plan.sections} section(s), {plan.courses} course line(s), timetables and teacher assignments. It cannot be undone.
          {count > 0 ? (
            <>
              {'\n\n'}
              {count === 1 ? 'This student goes' : `These ${count} students go`} back to the year before. After that you can promote or register them again. Their marks and payments stay:
              <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5">
                {plan.students.map((s) => (
                  <li key={s.studentCode}>
                    {s.studentName} ({s.studentCode}): {s.from} → {s.backTo}, {s.backToYear}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            '\n\nNo student is in this year.'
          )}
        </>
      ),
      label: `Type ${y.code} to confirm`,
      multiline: false,
      required: true,
      confirmLabel: 'Delete year',
      tone: 'danger',
    });
    if (typed === null) return;
    if (typed !== y.code) {
      onNotice(`Error: "${typed}" is not ${y.code}. Nothing was deleted.`);
      return;
    }
    await runApi(
      `/api/v1/academics/years/${y.id}?students=${count}`,
      'DELETE',
      null,
      `Academic year "${y.name}" was deleted.${count ? ` ${count} student(s) went back to the year before.` : ''}`,
    );
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'YEARS', label: 'Academic Years & Semesters', icon: Calendar },
          { key: 'GRADES_SECTIONS', label: 'Grades & Sections (9–12)', icon: Layers },
          { key: 'SUBJECTS_CURRICULUM', label: 'Subjects & Course Registration', icon: BookOpen },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSubTab(item.key as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#0B1843] text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* PANEL 1: ACADEMIC YEARS */}
      {subTab === 'YEARS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 p-5 bg-white border-slate-200 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Create academic year</h3>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Year Code</label>
                  <input
                    aria-label="Year Code"
                    type="text"
                    value={yearCode}
                    onChange={(e) => setYearCode(e.target.value)}
                    placeholder="2027-2028"
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Display Name</label>
                  <input
                    aria-label="Display Name"
                    type="text"
                    value={yearName}
                    onChange={(e) => setYearName(e.target.value)}
                    placeholder="2027/2028"
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Start Date</label>
                  <input
                    aria-label="Start Date"
                    type="date"
                    value={yearStart}
                    onChange={(e) => setYearStart(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">End Date</label>
                  <input
                    aria-label="End Date"
                    type="date"
                    value={yearEnd}
                    onChange={(e) => setYearEnd(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={makeCurrentYear}
                  onChange={(e) => setMakeCurrentYear(e.target.checked)}
                />
                <span>Set immediately as Current Active Academic Year</span>
              </label>
              <Button
                disabled={busy}
                onClick={() =>
                  void runApi(
                    '/api/v1/academics/years',
                    'POST',
                    {
                      code: yearCode.trim(),
                      name: yearName.trim(),
                      startDate: yearStart,
                      endDate: yearEnd,
                      isCurrent: makeCurrentYear,
                      autoCreateSemesters: true,
                    },
                    `Academic year "${yearName}" created with Semester 1 and Semester 2.`,
                  )
                }
                className="w-full bg-[#0B1843] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Create Academic Year
              </Button>
            </div>
          </Card>

          <Card className="lg:col-span-7 p-5 bg-white border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Configured Academic Years</h3>
            <div className="space-y-3">
              {years.map((y) => (
                <div key={y.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-sm text-slate-900">{y.name}</span>
                      <span className="font-mono text-slate-500 ml-2">({y.code})</span>
                      {y.isCurrent && (
                        <span className="ml-2 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          CURRENT YEAR
                        </span>
                      )}
                      <span className="ml-2 px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-semibold text-[10px]">
                        {readable(y.status)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(y.terms || []).length < 2 && y.status !== 'Closed' && y.status !== 'Archived' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void runApi(
                              `/api/v1/academics/years/${y.id}?action=semesters`,
                              'POST',
                              { action: 'semesters' },
                              `Added Semester 1 and Semester 2 for "${y.name}".`,
                            )
                          }
                          className="text-[11px] border-[#0B1843] text-[#0B1843]"
                        >
                          <Plus className="w-3 h-3 mr-1" /> Add Semester 1 &amp; 2
                        </Button>
                      )}
                      {!y.isCurrent && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void runApi(
                              `/api/v1/academics/years/${y.id}?action=set-current`,
                              'POST',
                              { action: 'set-current' },
                              `Set "${y.name}" as current active academic year.`,
                            )
                          }
                          className="text-[11px]"
                        >
                          <Star className="w-3 h-3 mr-1 text-amber-600" /> Set Current
                        </Button>
                      )}
                      {y.status !== 'Active' && (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void runApi(
                              `/api/v1/academics/years/${y.id}?action=activate`,
                              'POST',
                              { action: 'activate', makeCurrent: true },
                              `Academic year "${y.name}" activated.`,
                            )
                          }
                          className="bg-[#0B1843] text-white text-[11px]"
                        >
                          Activate
                        </Button>
                      )}
                      {y.status === 'Active' && !y.isCurrent && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void runApi(
                              `/api/v1/academics/years/${y.id}?action=close`,
                              'POST',
                              { action: 'close' },
                              `Academic year "${y.name}" closed.`,
                            )
                          }
                          className="text-rose-700 border-rose-200 text-[11px]"
                        >
                          Close
                        </Button>
                      )}
                      {!y.isCurrent && new Date(y.startDate) > new Date() && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void deleteYear(y)}
                          className="text-rose-700 border-rose-300 text-[11px]"
                        >
                          <Trash2 className="w-3 h-3 mr-1" /> Delete
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {new Date(y.startDate).toLocaleDateString()} → {new Date(y.endDate).toLocaleDateString()} · Terms:{' '}
                    {(y.terms || []).map((t) => t.name).join(', ') || 'None'}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* PANEL 2: GRADES & SECTIONS */}
      {subTab === 'GRADES_SECTIONS' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Create Grade */}
            <Card className="p-5 bg-white border-slate-200 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">Create Grade Level (Grades 9–12 only)</h3>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Grade Number (9–12)</label>
                  <input
                    aria-label="Grade Number (9–12)"
                    type="number"
                    min={9}
                    max={12}
                    value={gradeNumber}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setGradeNumber(n);
                      setGradeName(`Grade ${n}`);
                      setRequiresStream(n >= 11);
                    }}
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Grade Name</label>
                  <input
                    aria-label="Grade Name"
                    type="text"
                    value={gradeName}
                    onChange={(e) => setGradeName(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresStream}
                  onChange={(e) => setRequiresStream(e.target.checked)}
                />
                <span>Requires Stream Specialization (e.g. Natural / Social Science for Grade 11–12)</span>
              </label>
              <Button
                disabled={busy}
                onClick={() =>
                  void runApi(
                    '/api/v1/academics/grades',
                    'POST',
                    { gradeNumber, name: gradeName.trim(), requiresStream },
                    `Grade "${gradeName}" created.`,
                  )
                }
                className="bg-[#0B1843] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Add Grade Level
              </Button>
            </Card>

            {/* Create Section */}
            <Card className="p-5 bg-white border-slate-200 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-900">Create Class Section</h3>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Academic Year</label>
                  <select
                    aria-label="Academic Year"
                    value={secYearId}
                    onChange={(e) => setSecYearId(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                  >
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>{y.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Grade</label>
                  <select
                    aria-label="Grade"
                    value={secGradeId}
                    onChange={(e) => setSecGradeId(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                  >
                    {grades.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Section Name</label>
                  <input
                    aria-label="Section Name"
                    type="text"
                    value={secName}
                    onChange={(e) => setSecName(e.target.value)}
                    placeholder="Section 8-A"
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Seat Capacity</label>
                  <input
                    aria-label="Seat Capacity"
                    type="number"
                    min={5}
                    max={150}
                    value={secCapacity}
                    onChange={(e) => setSecCapacity(Number(e.target.value))}
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
              {selectedSecGrade?.requiresStream && (
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Required Stream</label>
                  <select
                    aria-label="Required Stream"
                    value={secStreamId}
                    onChange={(e) => setSecStreamId(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="">-- Select Stream --</option>
                    {streams.map((st) => (
                      <option key={st.id} value={st.id}>{st.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <Button
                disabled={busy || !secYearId || !secGradeId || (selectedSecGrade?.requiresStream && !secStreamId)}
                onClick={() =>
                  void runApi(
                    '/api/v1/academics/sections',
                    'POST',
                    {
                      academicYearId: secYearId,
                      gradeId: secGradeId,
                      streamId: selectedSecGrade?.requiresStream ? secStreamId : null,
                      name: secName.trim(),
                      capacity: Number(secCapacity),
                    },
                    `Section "${secName}" created.`,
                  )
                }
                className="bg-[#0B1843] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Create Section
              </Button>
            </Card>
          </div>

          {/* Grades & Sections Lists */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-4 p-5 bg-white border-slate-200 space-y-2 text-xs">
              <h4 className="font-bold text-slate-900">Active Grades ({grades.length})</h4>
              {grades.map((g) => (
                <div key={g.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <div>
                    <span className="font-bold text-slate-900">{g.name}</span>
                    <span className="text-[11px] text-slate-500 ml-1">
                      (#{g.gradeNumber}{g.requiresStream ? ' · Streamed' : ''})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void runApi(
                        `/api/v1/academics/grades/${g.id}`,
                        'PATCH',
                        { isActive: !g.isActive },
                        `Grade ${g.name} ${g.isActive ? 'deactivated' : 'activated'}.`,
                      )
                    }
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      g.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {g.isActive ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </Card>

            <Card className="lg:col-span-8 p-5 bg-white border-slate-200 space-y-3 text-xs">
              <h4 className="font-bold text-slate-900">Sections &amp; Occupancy ({sections.length})</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sections.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{s.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void runApi(
                            `/api/v1/academics/sections/${s.id}`,
                            'PATCH',
                            { isActive: !s.isActive },
                            `${sectionLabel(s.name)} ${s.isActive ? 'deactivated' : 'activated'}.`,
                          )
                        }
                        className="text-[10px] font-bold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                      >
                        <Power className="w-3 h-3" /> {s.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {s.grade?.name || 'Grade'} {s.stream ? `· ${s.stream.name}` : ''} · {s.academicYear?.code || ''}
                    </div>
                    <div className="text-[11px] font-mono font-bold text-[#0B1843]">
                      Occupancy: {s.occupied} / {s.capacity}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* PANEL 3: DEPARTMENTS, GRADE SUBJECTS, COURSE REGISTRATION & STORAGE */}
      {subTab === 'SUBJECTS_CURRICULUM' && (
        <div className="space-y-6">
          <CourseManagementPanel
            years={years}
            grades={allGrades}
            sections={sections}
            streams={streams}
            departments={departments}
            onNotice={onNotice}
            onChanged={onRefresh}
          />

          {/* Grade course catalog: subjects per academic year, grade and stream (database-driven). */}
          <GradeCourseCatalog
            years={years}
            grades={allGrades}
            streams={streams}
            subjects={subjects}
            onNotice={onNotice}
            onChanged={onRefresh}
          />
        </div>
      )}
    </div>
  );
}
