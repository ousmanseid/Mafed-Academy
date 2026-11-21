'use client';

import React, { useState } from 'react';
import {
  Clock,
  AlertTriangle,
  User,
  PhoneCall,
  CheckCircle,
  Search,
  Plus,
  Send,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { AttendanceInterventionItem } from '@/lib/gradehead-data';

export default function CrossSectionAttendancePage() {
  const {
    sections,
    attendanceInterventions,
    metrics,
    flagAttendanceIntervention,
    updateAttendanceStatus,
  } = useGradeHeadStore();

  const [notice, setNotice] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [section, setSection] = useState('11-A');
  const [totalAbsences, setTotalAbsences] = useState(8);
  const [unexcused, setUnexcused] = useState(5);
  const [reason, setReason] = useState('>15% Absence threshold exceeded (BR-010)');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');

  const handleCreateIntervention = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName || !guardianName) return;

    flagAttendanceIntervention({
      studentName,
      studentId: studentId || 'STD-2024-XXXX',
      section,
      totalAbsences: Number(totalAbsences),
      unexcusedAbsences: Number(unexcused),
      absenceRatePct: Math.round((Number(totalAbsences) / 60) * 100 * 10) / 10,
      triggerReason: reason,
      guardianName,
      guardianPhone: guardianPhone || '+251 91 123 4567',
      interventionStatus: 'PENDING_SUMMONS',
    });

    setShowAddModal(false);
    setStudentName('');
    setStudentId('');
    setGuardianName('');
    setGuardianPhone('');
    setNotice(`Attendance intervention flagged for ${studentName}. Summons logged.`);
  };

  const handleStatusChange = (id: string, status: AttendanceInterventionItem['interventionStatus']) => {
    updateAttendanceStatus(id, status);
    setNotice(`Attendance intervention status updated to ${status}.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Clock className="w-4 h-4" />
            <span>MOD-05 / BR-010 · Cross-Section Attendance & Chronic Absenteeism</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Cohort Cross-Section Attendance & Absenteeism Interventions
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Enforcing the 15% absence limit under BR-010 with automated parent summons and counseling
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Flag Attendance Case</span>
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

      {/* Cohort Attendance Rate Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {sections.map((sec) => (
          <Card key={sec.sectionCode} className="p-4 bg-white border-stitch-border">
            <span className="text-xs font-bold text-stitch-gold-700">Section {sec.sectionCode}</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">{sec.attendancePct}%</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                On Target
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
              <span>Roster: {sec.studentCount} Students</span>
              <span className="text-slate-400">Target &gt;= 95%</span>
            </div>
          </Card>
        ))}
      </div>

      {/* Interventions Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Chronic Absenteeism Interventions Docket (BR-010)</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Students exceeding 15% absence or 3 unexcused absences requiring formal guardian summons
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Student</th>
                <th className="p-3.5">Section</th>
                <th className="p-3.5">Absence Stats</th>
                <th className="p-3.5">Trigger Condition</th>
                <th className="p-3.5">Guardian Details</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {attendanceInterventions.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{item.studentName}</div>
                    <div className="font-mono text-[10px] text-slate-400">{item.studentId}</div>
                  </td>
                  <td className="p-3.5 font-bold text-slate-700">Sec {item.section}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-red-600 font-mono">{item.totalAbsences} days ({item.absenceRatePct}%)</div>
                    <div className="text-[10px] text-slate-500">{item.unexcusedAbsences} unexcused</div>
                  </td>
                  <td className="p-3.5 text-slate-700 font-medium text-[11px]">{item.triggerReason}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-800">{item.guardianName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{item.guardianPhone}</div>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.interventionStatus === 'RESOLVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.interventionStatus === 'CONFERENCE_SCHEDULED'
                          ? 'bg-purple-100 text-purple-800'
                          : item.interventionStatus === 'PENDING_SUMMONS'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.interventionStatus}
                    </span>
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      {item.interventionStatus === 'PENDING_SUMMONS' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.id, 'CONFERENCE_SCHEDULED')}
                          className="px-2 py-1 rounded bg-stitch-gold text-slate-900 font-bold hover:bg-stitch-gold-600 text-[11px]"
                        >
                          Summon Guardian
                        </button>
                      )}
                      {item.interventionStatus !== 'RESOLVED' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.id, 'RESOLVED')}
                          className="px-2 py-1 rounded bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 text-[11px]"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Flag Chronic Absenteeism Intervention
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateIntervention} className="space-y-3 mt-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Student Full Name *</label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Yared Getachew Bekele"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Student ID</label>
                  <input
                    type="text"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder="STD-2024-XXXX"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Section</label>
                  <select
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="11-A">11-A</option>
                    <option value="11-B">11-B</option>
                    <option value="11-C">11-C</option>
                    <option value="11-D">11-D</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Total Absences</label>
                  <input
                    type="number"
                    value={totalAbsences}
                    onChange={(e) => setTotalAbsences(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Unexcused Absences</label>
                  <input
                    type="number"
                    value={unexcused}
                    onChange={(e) => setUnexcused(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Guardian Name *</label>
                <input
                  type="text"
                  required
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="e.g. Getachew Bekele"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Guardian Phone</label>
                <input
                  type="text"
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="+251 91 234 5678"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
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
                  Save Intervention
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
