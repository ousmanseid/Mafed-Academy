'use client';

import React, { useState } from 'react';
import {
  TrendingDown,
  AlertTriangle,
  User,
  BookOpen,
  CheckCircle,
  Clock,
  Search,
  Plus,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { AcademicProbationItem } from '@/lib/gradehead-data';

export default function AcademicProbationPage() {
  const { probationList, updateProbationPlan } = useGradeHeadStore();
  const [selectedStudent, setSelectedStudent] = useState<AcademicProbationItem | null>(null);
  const [editPlan, setEditPlan] = useState('');
  const [editStatus, setEditStatus] = useState<AcademicProbationItem['status']>('ACTIVE');
  const [notice, setNotice] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const filteredList = probationList.filter(
    (p) =>
      p.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.studentId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.section.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleOpenEdit = (student: AcademicProbationItem) => {
    setSelectedStudent(student);
    setEditPlan(student.actionPlan);
    setEditStatus(student.status);
  };

  const handleSavePlan = () => {
    if (!selectedStudent) return;
    updateProbationPlan(selectedStudent.id, editPlan, editStatus);
    setNotice(`Academic recovery plan updated for ${selectedStudent.studentName}.`);
    setSelectedStudent(null);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <TrendingDown className="w-4 h-4" />
          <span>MOD-08 / BR-005 · Academic Probation & At-Risk Pastoral Triage</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Cohort Academic Probation & At-Risk Triage
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Targeted intervention for students with GPA &lt; 2.0 or failing core graduation requirements
        </p>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Critical Probation</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-red-600 font-heading">
              {probationList.filter((p) => p.riskLevel === 'CRITICAL_PROBATION').length} Students
            </span>
            <span className="text-[10px] bg-red-50 text-red-700 font-bold px-2 py-0.5 rounded">GPA &lt; 2.0</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Requires mandatory remedial tutorials</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Academic Warning</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-amber-600 font-heading">
              {probationList.filter((p) => p.riskLevel === 'ACADEMIC_WARNING').length} Students
            </span>
            <span className="text-[10px] bg-amber-50 text-amber-700 font-bold px-2 py-0.5 rounded">GPA 2.0 - 2.3</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">Subject clinic assignment & mentoring</div>
        </Card>

        <Card className="p-4 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Improving Status</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-emerald-600 font-heading">
              {probationList.filter((p) => p.riskLevel === 'IMPROVING').length} Students
            </span>
            <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2 py-0.5 rounded">Positive</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">On track for probation release</div>
        </Card>
      </div>

      {/* Search and Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="relative w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search by student name or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Student</th>
                <th className="p-3.5">Section</th>
                <th className="p-3.5">Current GPA</th>
                <th className="p-3.5">Failing / Deficient Subjects</th>
                <th className="p-3.5">Assigned Faculty Mentor</th>
                <th className="p-3.5">Intervention Action Plan</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredList.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{item.studentName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{item.studentId}</div>
                  </td>
                  <td className="p-3.5 font-bold text-slate-700">Sec {item.section}</td>
                  <td className="p-3.5">
                    <span
                      className={`font-extrabold font-mono text-xs px-2 py-0.5 rounded ${
                        item.currentGpa < 2.0
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {item.currentGpa.toFixed(2)}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <div className="flex flex-wrap gap-1">
                      {item.failingSubjects.map((sub) => (
                        <span
                          key={sub}
                          className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                        >
                          {sub}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="p-3.5 text-slate-700 font-medium">{item.mentorTeacher}</td>
                  <td className="p-3.5 max-w-xs text-slate-600 text-[11px] truncate">
                    {item.actionPlan}
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.status === 'RESOLVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'UNDER_REVIEW'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(item)}
                      className="px-2.5 py-1.5 rounded-lg bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 transition-colors"
                    >
                      Update Plan
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Edit Recovery Plan Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Academic Recovery Plan: {selectedStudent.studentName}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <div className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                >
                  <option value="ACTIVE">ACTIVE (On Probation)</option>
                  <option value="UNDER_REVIEW">UNDER REVIEW (Showing Progress)</option>
                  <option value="RESOLVED">RESOLVED (Probation Lifted)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tailored Action Plan</label>
                <textarea
                  rows={4}
                  value={editPlan}
                  onChange={(e) => setEditPlan(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSavePlan}
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                >
                  Save Plan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
