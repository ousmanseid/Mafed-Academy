'use client';

import React, { useState } from 'react';
import {
  Calendar,
  Layers,
  BookOpen,
  Plus,
  CheckCircle2,
  Power,
  Star,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { isEnrollmentGradeNumber } from '@mafed/shared';
import { Button } from '@/components/ui/button';
import { GradeCourseCatalog } from './grade-course-catalog';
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
  const [yearCode, setYearCode] = useState('2027-2028');
  const [yearName, setYearName] = useState('2027/2028 Academic Year');
  const [yearStart, setYearStart] = useState('2027-09-01');
  const [yearEnd, setYearEnd] = useState('2028-06-30');
  const [makeCurrentYear, setMakeCurrentYear] = useState(false);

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

  // Department & Subject Form
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [subjCode, setSubjCode] = useState('');
  const [subjName, setSubjName] = useState('');
  const [subjDeptId, setSubjDeptId] = useState(departments[0]?.id || '');
  const [editSubjId, setEditSubjId] = useState<string | null>(null);
  const [editSubjName, setEditSubjName] = useState('');
  const [editSubjDeptId, setEditSubjDeptId] = useState('');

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

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'YEARS', label: 'Academic Years & Semesters', icon: Calendar },
          { key: 'GRADES_SECTIONS', label: 'Grades & Sections (9–12)', icon: Layers },
          { key: 'SUBJECTS_CURRICULUM', label: 'Subjects & Grade Course Catalog', icon: BookOpen },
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
            <h3 className="text-sm font-bold text-slate-900">Create Academic Year (Auto Semester 1 &amp; 2)</h3>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Year Code</label>
                  <input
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
                    type="date"
                    value={yearStart}
                    onChange={(e) => setYearStart(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">End Date</label>
                  <input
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
                        {y.status}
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
                    `Grade "${gradeName}" created in PostgreSQL.`,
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
                            `Section ${s.name} ${s.isActive ? 'deactivated' : 'activated'}.`,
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

      {/* PANEL 3: SUBJECTS & CURRICULUM */}
      {subTab === 'SUBJECTS_CURRICULUM' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            {/* Create Department */}
            <Card className="p-5 bg-white border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">1. Add Department</h3>
              <input
                type="text"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="Code e.g. NAT_SCI"
                className="w-full p-2 rounded-lg border border-slate-300"
              />
              <input
                type="text"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Name e.g. Natural Sciences"
                className="w-full p-2 rounded-lg border border-slate-300"
              />
              <Button
                disabled={busy || !deptCode.trim() || !deptName.trim()}
                onClick={() =>
                  void runApi(
                    '/api/v1/academics/departments',
                    'POST',
                    { code: deptCode.trim(), name: deptName.trim() },
                    `Department "${deptName}" created.`,
                  ).then((ok) => {
                    if (ok) {
                      setDeptCode('');
                      setDeptName('');
                    }
                  })
                }
                className="w-full bg-slate-900 text-white font-bold"
              >
                Create Department
              </Button>
            </Card>

            {/* Create Subject */}
            <Card className="p-5 bg-white border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">2. Add Subject / Course</h3>
              <input
                type="text"
                value={subjCode}
                onChange={(e) => setSubjCode(e.target.value)}
                placeholder="Code e.g. MATH-08"
                className="w-full p-2 rounded-lg border border-slate-300"
              />
              <input
                type="text"
                value={subjName}
                onChange={(e) => setSubjName(e.target.value)}
                placeholder="Name e.g. Mathematics"
                className="w-full p-2 rounded-lg border border-slate-300"
              />
              <select
                value={subjDeptId}
                onChange={(e) => setSubjDeptId(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Select Department --</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <Button
                disabled={busy || !subjCode.trim() || !subjName.trim() || !subjDeptId}
                onClick={() =>
                  void runApi(
                    '/api/v1/academics/subjects',
                    'POST',
                    { code: subjCode.trim(), name: subjName.trim(), departmentId: subjDeptId },
                    `Subject "${subjName}" created.`,
                  ).then((ok) => {
                    if (ok) {
                      setSubjCode('');
                      setSubjName('');
                    }
                  })
                }
                className="w-full bg-[#0B1843] text-white font-bold"
              >
                Create Subject
              </Button>
            </Card>

          </div>

          <Card className="p-5 bg-white border-slate-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Master Courses &amp; Subjects ({subjects.length})</h3>
                <p className="text-[11px] text-slate-500">
                  Deactivating prevents new assignments and coursework while preserving all historical marks and results.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Code</th>
                    <th className="py-2 px-3">Subject Name</th>
                    <th className="py-2 px-3">Department</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subjects.map((sub) => {
                    const isEditingSubj = editSubjId === sub.id;
                    const isSubjActive = sub.isActive !== false;
                    return (
                      <tr key={sub.id} className={isSubjActive ? '' : 'bg-slate-50 text-slate-400'}>
                        <td className="py-2 px-3 font-mono font-bold text-[#0B1843]">{sub.code}</td>
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {isEditingSubj ? (
                            <input
                              type="text"
                              value={editSubjName}
                              onChange={(e) => setEditSubjName(e.target.value)}
                              className="w-full p-1 rounded border border-slate-300 text-xs bg-white"
                            />
                          ) : (
                            sub.name
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {isEditingSubj ? (
                            <select
                              value={editSubjDeptId}
                              onChange={(e) => setEditSubjDeptId(e.target.value)}
                              className="p-1 rounded border border-slate-300 text-xs bg-white"
                            >
                              {departments.map((d) => (
                                <option key={d.id} value={d.id}>{d.name}</option>
                              ))}
                            </select>
                          ) : (
                            sub.department?.name || departments.find((d) => d.id === sub.departmentId)?.name || '—'
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isSubjActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                            {isSubjActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                          {isEditingSubj ? (
                            <>
                              <button
                                type="button"
                                disabled={busy || !editSubjName.trim()}
                                onClick={() =>
                                  void runApi(
                                    `/api/v1/academics/subjects/${sub.id}`,
                                    'PATCH',
                                    { name: editSubjName.trim(), departmentId: editSubjDeptId || undefined },
                                    `Subject "${editSubjName.trim()}" updated.`,
                                  ).then((ok) => {
                                    if (ok) setEditSubjId(null);
                                  })
                                }
                                className="font-bold text-emerald-700 hover:underline"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditSubjId(null)}
                                className="font-bold text-slate-500 hover:underline"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditSubjId(sub.id);
                                  setEditSubjName(sub.name);
                                  setEditSubjDeptId(sub.departmentId);
                                }}
                                className="font-bold text-[#0B1843] hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runApi(
                                    `/api/v1/academics/subjects/${sub.id}`,
                                    'PATCH',
                                    { isActive: !isSubjActive },
                                    `Subject "${sub.name}" ${isSubjActive ? 'deactivated' : 'activated'}.`,
                                  )
                                }
                                className={`font-bold hover:underline ${isSubjActive ? 'text-amber-700' : 'text-emerald-700'}`}
                              >
                                {isSubjActive ? 'Deactivate' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runApi(
                                    `/api/v1/academics/subjects/${sub.id}`,
                                    'DELETE',
                                    null,
                                    `Subject "${sub.name}" removed from catalog.`,
                                  )
                                }
                                className="font-bold text-rose-600 hover:underline"
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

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
