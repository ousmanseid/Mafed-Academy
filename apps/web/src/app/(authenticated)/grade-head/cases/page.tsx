'use client';

import React, { useState } from 'react';
import {
  ShieldAlert,
  Search,
  Filter,
  CheckCircle,
  AlertTriangle,
  ArrowUpRight,
  User,
  Clock,
  Plus,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { DisciplinaryCaseItem } from '@/lib/gradehead-data';

export default function DisciplinaryCasesPage() {
  const { cases, updateCaseStatus, escalateToDirector, logDisciplinaryCase } = useGradeHeadStore();
  const [filterSeverity, setFilterSeverity] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCase, setSelectedCase] = useState<DisciplinaryCaseItem | null>(null);
  const [hearingNotes, setHearingNotes] = useState('');
  const [restorativeOutcome, setRestorativeOutcome] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const filteredCases = cases.filter((c) => {
    const matchesSeverity = filterSeverity === 'ALL' || c.severity === filterSeverity;
    const matchesStatus = filterStatus === 'ALL' || c.status === filterStatus;
    const matchesSearch =
      c.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.studentId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.caseNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.incidentType.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSeverity && matchesStatus && matchesSearch;
  });

  const handleOpenHearing = (c: DisciplinaryCaseItem) => {
    setSelectedCase(c);
    setHearingNotes(c.hearingNotes || '');
    setRestorativeOutcome(c.restorativeOutcome || '');
  };

  const handleSaveResolution = (status: 'RESOLVED' | 'INVESTIGATING') => {
    if (!selectedCase) return;
    updateCaseStatus(selectedCase.id, status, hearingNotes, restorativeOutcome);
    setNotice(`Case ${selectedCase.caseNumber} updated to ${status}. Restorative record logged.`);
    setSelectedCase(null);
  };

  const handleEscalateCase = () => {
    if (!selectedCase) return;
    escalateToDirector(selectedCase.id, hearingNotes || 'Escalated by Head of Grade for formal suspension.');
    setNotice(`Case ${selectedCase.caseNumber} escalated to School Director (ACT-03).`);
    setSelectedCase(null);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <ShieldAlert className="w-4 h-4" />
          <span>MOD-09 / WF-08 / BR-016 · Disciplinary & Pastoral Interventions</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Cohort Disciplinary & Pastoral Cases Docket
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Formal hearings, behavioral counseling, restorative justice protocols, and Director escalation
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

      {/* Filter and Search Bar */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by student, ID, or case number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          >
            <option value="ALL">All Severities</option>
            <option value="LEVEL_1_WARNING">Level 1: Warning</option>
            <option value="LEVEL_2_PARENT_CONFERENCE">Level 2: Parent Conference</option>
            <option value="LEVEL_3_SUSPENSION_REVIEW">Level 3: Suspension Review</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="INVESTIGATING">Investigating</option>
            <option value="ESCALATED_TO_DIRECTOR">Escalated to Director</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </Card>

      {/* Cases Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Case Code</th>
                <th className="p-3.5">Student / Section</th>
                <th className="p-3.5">Incident Nature</th>
                <th className="p-3.5">Severity</th>
                <th className="p-3.5">Reported</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCases.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{c.caseNumber}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{c.studentName}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {c.studentId} · Sec {c.section}
                    </div>
                  </td>
                  <td className="p-3.5 max-w-xs">
                    <div className="font-medium text-slate-800 truncate">{c.incidentType}</div>
                    <div className="text-[10px] text-slate-400 truncate">{c.details}</div>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        c.severity === 'LEVEL_3_SUSPENSION_REVIEW'
                          ? 'bg-red-100 text-red-800'
                          : c.severity === 'LEVEL_2_PARENT_CONFERENCE'
                          ? 'bg-purple-100 text-purple-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {c.severity}
                    </span>
                  </td>
                  <td className="p-3.5 text-slate-500 text-[11px] whitespace-nowrap">{c.reportedAt}</td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        c.status === 'RESOLVED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : c.status === 'ESCALATED_TO_DIRECTOR'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleOpenHearing(c)}
                      className="px-2.5 py-1.5 rounded-lg bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 transition-colors"
                    >
                      Conduct Hearing
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Hearing Modal */}
      {selectedCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-xs font-mono font-bold text-stitch-gold-700">{selectedCase.caseNumber}</span>
                <h3 className="text-base font-bold text-slate-900">
                  Pastoral Disciplinary Hearing: {selectedCase.studentName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCase(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 mt-4 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="font-bold text-slate-700 block">Incident: {selectedCase.incidentType}</span>
                <p className="text-slate-600 mt-1">{selectedCase.details}</p>
                <div className="mt-2 text-[11px] text-slate-400">
                  Reported by: <strong>{selectedCase.reportedBy}</strong> · Severity: <strong>{selectedCase.severity}</strong>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Hearing Notes & Evidence Findings</label>
                <textarea
                  rows={3}
                  value={hearingNotes}
                  onChange={(e) => setHearingNotes(e.target.value)}
                  placeholder="Record statements from student, teachers, and witnesses..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Restorative Outcome / Sanction</label>
                <textarea
                  rows={2}
                  value={restorativeOutcome}
                  onChange={(e) => setRestorativeOutcome(e.target.value)}
                  placeholder="Specify restorative actions: written reflection, community hours, or counseling compact..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-100 flex-wrap gap-2">
                {selectedCase.severity === 'LEVEL_3_SUSPENSION_REVIEW' && (
                  <button
                    type="button"
                    onClick={handleEscalateCase}
                    className="px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-bold shadow-xs"
                  >
                    Escalate Suspension to Director (ACT-03)
                  </button>
                )}
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => handleSaveResolution('INVESTIGATING')}
                    className="px-3 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 font-bold"
                  >
                    Keep In Review
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveResolution('RESOLVED')}
                    className="px-3 py-2 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                  >
                    Resolve & Sign Off
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
