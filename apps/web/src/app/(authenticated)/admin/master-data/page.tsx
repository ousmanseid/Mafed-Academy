'use client';

import React, { useState } from 'react';
import {
  Layers,
  BookOpen,
  Plus,
  Search,
  CheckCircle,
  Building,
  GraduationCap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';
import { MasterCourseItem } from '@/lib/admin-data';

export default function AcademicMasterDataPage() {
  const { courses, addCourse } = useAdminStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [streamFilter, setStreamFilter] = useState('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [courseCode, setCourseCode] = useState('');
  const [title, setTitle] = useState('');
  const [gradeLevel, setGradeLevel] = useState('Grade 11');
  const [stream, setStream] = useState<'Common' | 'Natural Science (STEM)' | 'Social Science'>('Common');
  const [credits, setCredits] = useState(4);
  const [weeklyPeriods, setWeeklyPeriods] = useState(4);
  const [departmentLead, setDepartmentLead] = useState('');

  const filteredCourses = courses.filter((c) => {
    const matchesStream = streamFilter === 'ALL' || c.stream === streamFilter;
    const matchesSearch =
      c.courseCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.gradeLevel.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesStream && matchesSearch;
  });

  const handleAddCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseCode || !title) return;

    addCourse({
      courseCode,
      title,
      gradeLevel,
      stream,
      credits: Number(credits),
      weeklyPeriods: Number(weeklyPeriods),
      departmentLead: departmentLead || 'Academic Department Head',
      status: 'ACTIVE',
    });

    setShowAddModal(false);
    setCourseCode('');
    setTitle('');
    setDepartmentLead('');
    setNotice(`Course ${courseCode}: this action is not connected to a live service. No catalog record was created.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Layers className="w-4 h-4" />
            <span>MOD-02 · Academic Master Data Catalog</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Academic Programs, Courses & Curriculum Catalog
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Authoritative course definitions, credit weightings, stream allocations, and departmental leads
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Add Master Course</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by course code, title, or grade..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={streamFilter}
            onChange={(e) => setStreamFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          >
            <option value="ALL">All Academic Streams</option>
            <option value="Common">Common Curriculum</option>
            <option value="Natural Science (STEM)">Natural Science (STEM)</option>
            <option value="Social Science">Social Science</option>
          </select>
        </div>
      </Card>

      {/* Course Catalog Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Course Code</th>
                <th className="p-3.5">Course Title</th>
                <th className="p-3.5">Grade Level</th>
                <th className="p-3.5">Stream</th>
                <th className="p-3.5 text-center">Credits</th>
                <th className="p-3.5 text-center">Periods / Wk</th>
                <th className="p-3.5">Department Lead</th>
                <th className="p-3.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCourses.map((c) => (
                <tr key={c.courseCode} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{c.courseCode}</td>
                  <td className="p-3.5 font-bold text-slate-900">{c.title}</td>
                  <td className="p-3.5 text-slate-700">{c.gradeLevel}</td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        c.stream.includes('STEM')
                          ? 'bg-blue-100 text-blue-800'
                          : c.stream.includes('Social')
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {c.stream}
                    </span>
                  </td>
                  <td className="p-3.5 text-center font-bold font-mono">{c.credits}</td>
                  <td className="p-3.5 text-center font-bold font-mono">{c.weeklyPeriods}</td>
                  <td className="p-3.5 text-slate-700">{c.departmentLead}</td>
                  <td className="p-3.5 text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      <CheckCircle className="w-3 h-3" />
                      Active
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add Course Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Add Course to Master Catalog</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleAddCourse} className="space-y-3 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Course Code *</label>
                  <input
                    type="text"
                    required
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="e.g. BIO-G11-04"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Grade Level</label>
                  <select
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="Grade 9">Grade 9</option>
                    <option value="Grade 10">Grade 10</option>
                    <option value="Grade 11">Grade 11</option>
                    <option value="Grade 12">Grade 12</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Course Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Molecular Biology & Genetics"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Curricular Stream</label>
                <select
                  value={stream}
                  onChange={(e) => setStream(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="Common">Common Curriculum</option>
                  <option value="Natural Science (STEM)">Natural Science (STEM)</option>
                  <option value="Social Science">Social Science</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Credit Units</label>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={credits}
                    onChange={(e) => setCredits(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Weekly Periods</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={weeklyPeriods}
                    onChange={(e) => setWeeklyPeriods(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Department Lead / Supervisor</label>
                <input
                  type="text"
                  value={departmentLead}
                  onChange={(e) => setDepartmentLead(e.target.value)}
                  placeholder="e.g. Samuel Mengistu (Department Head)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                >
                  Save Course
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
