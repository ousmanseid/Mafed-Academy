'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  ShieldAlert,
  AlertTriangle,
  CheckCircle,
  TrendingDown,
  Clock,
  Layers,
  ChevronRight,
  Award,
  PhoneCall,
  Sparkles,
  User,
  Plus,
  BookOpen,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';

export default function HeadOfGradeConsolePage() {
  const {
    cases,
    sections,
    probationList,
    attendanceInterventions,
    houses,
    metrics,
    profile,
    updateCaseStatus,
    escalateToDirector,
    logDisciplinaryCase,
  } = useGradeHeadStore();

  const [notice, setNotice] = useState<string | null>(null);
  const [showLogModal, setShowLogModal] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentId, setNewStudentId] = useState('');
  const [newSection, setNewSection] = useState('11-A');
  const [newIncidentType, setNewIncidentType] = useState('');
  const [newSeverity, setNewSeverity] = useState<'LEVEL_1_WARNING' | 'LEVEL_2_PARENT_CONFERENCE' | 'LEVEL_3_SUSPENSION_REVIEW'>('LEVEL_1_WARNING');
  const [newDetails, setNewDetails] = useState('');

  const handleResolve = (id: string) => {
    updateCaseStatus(id, 'RESOLVED', 'Hearing concluded by Head of Grade.', 'Restorative counseling pledge completed.');
    setNotice(`Disciplinary case ${id} marked as resolved. Counseling log saved.`);
  };

  const handleEscalate = (id: string) => {
    escalateToDirector(id, 'Level 3 offense escalated to Director ACT-03 for formal suspension review.');
    setNotice(`Disciplinary case ${id} escalated to School Director office for suspension review.`);
  };

  const handleSubmitNewCase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName || !newIncidentType) return;
    logDisciplinaryCase({
      studentName: newStudentName,
      studentId: newStudentId || 'STD-2024-XXXX',
      section: newSection,
      incidentType: newIncidentType,
      severity: newSeverity,
      status: 'OPEN',
      reportedBy: profile.fullName || 'Head of Grade (not identified)',
      details: newDetails || 'Logged via Head of Grade Console.',
    });
    setShowLogModal(false);
    setNewStudentName('');
    setNewStudentId('');
    setNewIncidentType('');
    setNewDetails('');
    setNotice('Incident recorded locally (not connected to a live service).');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Users className="w-4 h-4" />
            <span>Cohort Pastoral Care & Grade Level Oversight · ACT-10</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Head of Grade 11 Console
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cohort academic standing, cross-section balancing, pastoral interventions, and disciplinary hearings
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLogModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Log Pastoral Incident</span>
          </button>
        </div>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_10}
        customNotice="Head of Grade Authority: Grade cohort pastoral care, section balancing, at-risk interventions, and disciplinary hearings. Major suspensions require escalation to the School Director."
      />

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Link
          href="/grade-head/cases"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <ShieldAlert className="w-5 h-5 mx-auto text-red-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Cases</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">{cases.filter(c => c.status !== 'RESOLVED').length} Active</span>
        </Link>
        <Link
          href="/grade-head/academics"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <CheckCircle className="w-5 h-5 mx-auto text-emerald-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Academics</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">Consensus</span>
        </Link>
        <Link
          href="/grade-head/probation"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <TrendingDown className="w-5 h-5 mx-auto text-amber-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Probation</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">{probationList.filter(p => p.status === 'ACTIVE').length} Students</span>
        </Link>
        <Link
          href="/grade-head/attendance"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Clock className="w-5 h-5 mx-auto text-blue-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Attendance</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">{metrics.averageCohortAttendance}% Cohort</span>
        </Link>
        <Link
          href="/grade-head/houses"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <Award className="w-5 h-5 mx-auto text-stitch-gold-700 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Houses</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">4 Houses</span>
        </Link>
        <Link
          href="/grade-head/conferences"
          className="p-3 bg-white border border-slate-200 rounded-xl hover:border-stitch-gold hover:shadow-xs transition-all text-center group"
        >
          <PhoneCall className="w-5 h-5 mx-auto text-purple-600 group-hover:scale-110 transition-transform mb-1.5" />
          <span className="block text-xs font-bold text-slate-900">Conferences</span>
          <span className="block text-[10px] text-slate-500 mt-0.5">Parent Docket</span>
        </Link>
      </div>

      {/* Cohort Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cohort Enrollment</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{metrics.totalStudents} Students</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">{sections.length} Sections</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>11-A, 11-B (STEM) · 11-C, 11-D (Social)</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Cohort Attendance</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{metrics.averageCohortAttendance}%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Good</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Daily cohort average (target &gt;= 95%)
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">At-Risk Interventions</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{probationList.length} Students</span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Monitor</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <TrendingDown className="w-3.5 h-3.5 text-amber-600" />
            <span>GPA &lt; 2.5 or Attendance &lt; 85%</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Disciplinary</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {cases.filter((c) => c.status !== 'RESOLVED').length} Cases
            </span>
            <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded">Action</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
            <span>WF-17 Disciplinary Protocol</span>
          </div>
        </Card>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Disciplinary Cases Docket */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-stitch-gold-700" />
              Cohort Disciplinary & Pastoral Interventions (MOD-11, WF-17)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Structured incident management with guardian notification and restorative intervention
            </p>
          </div>
          <Link
            href="/grade-head/cases"
            className="inline-flex items-center gap-1 text-xs font-bold text-stitch-primary hover:text-stitch-primary-600 hover:underline"
          >
            <span>Full Docket</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {cases.map((c) => (
            <div key={c.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900">{c.studentName}</span>
                  <span className="font-mono text-slate-500">({c.studentId})</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                    Section {c.section}
                  </span>
                  <span
                    className={
                      c.severity === 'LEVEL_3_SUSPENSION_REVIEW'
                        ? 'px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-bold text-[10px]'
                        : c.severity === 'LEVEL_2_PARENT_CONFERENCE'
                        ? 'px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-bold text-[10px]'
                        : 'px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]'
                    }
                  >
                    {c.severity}
                  </span>
                </div>
                <p className="text-slate-600 text-xs">{c.incidentType}</p>
                <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
                  <span>Reported: <strong className="text-slate-600 font-mono">{c.reportedAt}</strong></span>
                  <span>•</span>
                  <span>Status: <strong className="text-slate-700">{c.status}</strong></span>
                  {c.hearingNotes && (
                    <>
                      <span>•</span>
                      <span className="text-slate-500 italic">Notes: {c.hearingNotes}</span>
                    </>
                  )}
                </div>
              </div>

              {c.status !== 'RESOLVED' ? (
                <div className="flex items-center gap-2 shrink-0">
                  {c.status !== 'ESCALATED_TO_DIRECTOR' && c.severity === 'LEVEL_3_SUSPENSION_REVIEW' && (
                    <button
                      type="button"
                      onClick={() => handleEscalate(c.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-bold hover:bg-red-100"
                    >
                      <span>Escalate to Director</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleResolve(c.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Conclude Hearing</span>
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0">
                  <CheckCircle className="w-3.5 h-3.5" />
                  Resolved
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Cohort Sections Overview Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sections.map((sec) => (
          <Card key={sec.sectionCode} className="p-5 bg-white border-stitch-border">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold text-stitch-gold-700">Section {sec.sectionCode}</span>
                <h4 className="text-sm font-bold text-slate-900">{sec.stream}</h4>
              </div>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs font-bold">
                {sec.studentCount} Students
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 block">Homeroom</span>
                <span className="font-bold text-slate-800 text-[11px] truncate block">{sec.homeroomTeacher}</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 block">Avg GPA</span>
                <span className="font-extrabold text-stitch-primary block">{sec.averageGpa.toFixed(2)}</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 block">Attendance</span>
                <span className="font-extrabold text-emerald-600 block">{sec.attendancePct}%</span>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Modal: Log Pastoral Incident */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-stitch-gold" />
                <span>Log Disciplinary / Pastoral Incident</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmitNewCase} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Student Full Name *</label>
                <input
                  type="text"
                  required
                  value={newStudentName}
                  onChange={(e) => setNewStudentName(e.target.value)}
                  placeholder="Enter full student name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Student ID</label>
                  <input
                    type="text"
                    value={newStudentId}
                    onChange={(e) => setNewStudentId(e.target.value)}
                    placeholder="STD-2024-XXXX"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Section *</label>
                  <select
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                  >
                    <option value="11-A">11-A (STEM)</option>
                    <option value="11-B">11-B (STEM)</option>
                    <option value="11-C">11-C (Social)</option>
                    <option value="11-D">11-D (Social)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Severity Protocol (WF-08 / BR-016) *</label>
                <select
                  value={newSeverity}
                  onChange={(e) => setNewSeverity(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                >
                  <option value="LEVEL_1_WARNING">Level 1: Warning / Informal Counseling</option>
                  <option value="LEVEL_2_PARENT_CONFERENCE">Level 2: Parent Conference Summons</option>
                  <option value="LEVEL_3_SUSPENSION_REVIEW">Level 3: Suspension Review (Director Escalation)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Incident Summary *</label>
                <input
                  type="text"
                  required
                  value={newIncidentType}
                  onChange={(e) => setNewIncidentType(e.target.value)}
                  placeholder="e.g. Unexcused absence from laboratory safety session"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Full Incident Report</label>
                <textarea
                  rows={3}
                  value={newDetails}
                  onChange={(e) => setNewDetails(e.target.value)}
                  placeholder="Document dates, locations, witnesses and initial responses..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-sm"
                >
                  Save Incident
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
