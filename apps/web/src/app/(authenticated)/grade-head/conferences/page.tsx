'use client';

import React, { useState } from 'react';
import {
  PhoneCall,
  Calendar,
  Clock,
  User,
  CheckCircle,
  Plus,
  Search,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useGradeHeadStore } from '@/lib/use-gradehead-store';
import { ParentConferenceItem } from '@/lib/gradehead-data';

export default function ParentConferencesPage() {
  const { conferences, scheduleConference, updateConferenceStatus } = useGradeHeadStore();
  const [notice, setNotice] = useState<string | null>(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [section, setSection] = useState('11-A');
  const [guardianName, setGuardianName] = useState('');
  const [scheduledDate, setScheduledDate] = useState('2026-11-26');
  const [scheduledTime, setScheduledTime] = useState('10:00 AM');
  const [agenda, setAgenda] = useState('');
  const [selectedConf, setSelectedConf] = useState<ParentConferenceItem | null>(null);
  const [outcomeNotes, setOutcomeNotes] = useState('');

  const handleCreateConference = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName || !guardianName || !agenda) return;

    scheduleConference({
      studentName,
      studentId: studentId || 'STD-2024-XXXX',
      section,
      guardianName,
      scheduledDate,
      scheduledTime,
      agenda,
      status: 'SCHEDULED',
    });

    setShowScheduleModal(false);
    setStudentName('');
    setStudentId('');
    setGuardianName('');
    setAgenda('');
    setNotice(`Parent conference scheduled with ${guardianName} for ${studentName}.`);
  };

  const handleCompleteConference = () => {
    if (!selectedConf) return;
    updateConferenceStatus(selectedConf.id, 'COMPLETED', outcomeNotes);
    setNotice(`Conference ${selectedConf.conferenceId} marked as completed with signed outcome compact.`);
    setSelectedConf(null);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <PhoneCall className="w-4 h-4" />
            <span>MOD-11 · Parent Intervention Conferences & Summons Register</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Parent & Guardian Pastoral Conferences Docket
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Formal Level 2 disciplinary inquiries, academic intervention compacts, and restorative guardian dialogues
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowScheduleModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Conference</span>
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

      {/* Conferences Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Conference Code</th>
                <th className="p-3.5">Student / Sec</th>
                <th className="p-3.5">Guardian Name</th>
                <th className="p-3.5">Date & Time</th>
                <th className="p-3.5">Agenda Topic</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {conferences.map((conf) => (
                <tr key={conf.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{conf.conferenceId}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{conf.studentName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{conf.studentId} · Sec {conf.section}</div>
                  </td>
                  <td className="p-3.5 font-bold text-slate-800">{conf.guardianName}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-700">{conf.scheduledDate}</div>
                    <div className="text-[10px] text-slate-400">{conf.scheduledTime}</div>
                  </td>
                  <td className="p-3.5 max-w-xs text-slate-700 text-[11px] truncate">{conf.agenda}</td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        conf.status === 'COMPLETED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : conf.status === 'SCHEDULED'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {conf.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    {conf.status === 'SCHEDULED' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedConf(conf);
                          setOutcomeNotes(conf.outcomeAgreement || '');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-stitch-primary text-white font-bold hover:bg-stitch-primary-600 transition-colors"
                      >
                        Conclude & Sign
                      </button>
                    ) : (
                      <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Signed
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Schedule Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Schedule Parent Intervention Conference</h3>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateConference} className="space-y-3 mt-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Student Full Name *</label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Blen Tesfaye Girma"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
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
              <div>
                <label className="block font-bold text-slate-700 mb-1">Guardian Full Name *</label>
                <input
                  type="text"
                  required
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="e.g. Tesfaye Girma"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Time</label>
                  <input
                    type="text"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    placeholder="10:00 AM"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Agenda / Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  placeholder="e.g. Level 2 Disciplinary Warning & Restorative Compact"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                >
                  Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Conclude Modal */}
      {selectedConf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Conclude Conference: {selectedConf.studentName}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedConf(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 mt-4 text-xs">
              <p className="text-slate-600">
                Guardian: <strong>{selectedConf.guardianName}</strong> · Agenda: <em>{selectedConf.agenda}</em>
              </p>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Agreed Restorative Action Compact</label>
                <textarea
                  rows={3}
                  value={outcomeNotes}
                  onChange={(e) => setOutcomeNotes(e.target.value)}
                  placeholder="Guardian agreed to monitor homework logs daily; student agreed to complete conduct pledge..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedConf(null)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCompleteConference}
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                >
                  Sign & Complete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
