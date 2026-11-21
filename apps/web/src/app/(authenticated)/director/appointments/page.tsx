'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  UserCheck,
  CheckCircle,
  XCircle,
  PlusCircle,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Calendar,
  Award,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useDirectorStore } from '@/lib/use-director-store';
import { LeadershipAppointmentItem } from '@/lib/director-data';

export default function DirectorAppointmentsPage() {
  const { appointments, activateAppointment, revokeAppointment, createAppointment } = useDirectorStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [selectedAppointmentForRevoke, setSelectedAppointmentForRevoke] = useState<LeadershipAppointmentItem | null>(null);
  const [revocationReason, setRevocationReason] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // New appointment form state
  const [leaderName, setLeaderName] = useState('');
  const [roleTitle, setRoleTitle] = useState<'Department Head' | 'Head of Grade' | 'Academic Supervisor' | 'Curriculum Coordinator'>('Department Head');
  const [departmentOrGrade, setDepartmentOrGrade] = useState('');
  const [startDate, setStartDate] = useState('2026-09-01');
  const [endDate, setEndDate] = useState('2028-08-31');

  const handleActivate = (id: string) => {
    activateAppointment(id);
    setFeedbackNotice(`Leadership appointment ${id} officially activated by School Director (WF-13, BR-021).`);
  };

  const handleRevokeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppointmentForRevoke || !revocationReason.trim()) return;

    revokeAppointment(selectedAppointmentForRevoke.id, revocationReason.trim());
    setFeedbackNotice(
      `Appointment ${selectedAppointmentForRevoke.appointmentRef} revoked with audited justification (WF-13).`
    );
    setRevokeModalOpen(false);
    setSelectedAppointmentForRevoke(null);
    setRevocationReason('');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaderName.trim() || !departmentOrGrade.trim()) return;

    createAppointment(leaderName.trim(), roleTitle, departmentOrGrade.trim(), startDate, endDate);
    setFeedbackNotice(`New leadership appointment commissioned for ${leaderName} (Draft state).`);
    setModalOpen(false);
    setLeaderName('');
    setDepartmentOrGrade('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <UserCheck className="w-4 h-4" />
            <span>Academic Leadership Governance · WF-13, BR-021, BR-022, IC-11</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Academic Leadership Appointments
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Sole executive power to commission and revoke Department Heads (ACT-09) and Heads of Grade (ACT-10) with audited term dates
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setModalOpen(true)}
            className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Commission Academic Leader</span>
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_03}
        customNotice="Director Authority: Exclusive power to appoint Department Heads and Heads of Grade with mandatory audited term dates (BR-021, IC-11)."
      />

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Appointments Grid */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-stitch-gold-700" />
              <span>Commissioned Leadership Roster ({appointments.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Active appointments with mandatory start and end dates (IC-11)
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Appointment Ref</th>
                <th className="py-2.5 px-3">Leader Name & Staff ID</th>
                <th className="py-2.5 px-3">Leadership Role</th>
                <th className="py-2.5 px-3">Directorate / Cohort</th>
                <th className="py-2.5 px-3">Term Period (IC-11)</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Executive Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((apt) => (
                <tr key={apt.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {apt.appointmentRef}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{apt.leaderName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{apt.staffId}</div>
                  </td>
                  <td className="py-3 px-3 font-medium text-slate-800">{apt.roleTitle}</td>
                  <td className="py-3 px-3 text-slate-600">{apt.departmentOrGrade}</td>
                  <td className="py-3 px-3">
                    <span className="font-mono text-slate-700 text-[11px] block">
                      {apt.startDate} → {apt.endDate}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        apt.status === 'Active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : apt.status === 'Draft'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {apt.status}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right space-x-1.5">
                    {apt.status === 'Draft' && (
                      <Button
                        size="sm"
                        onClick={() => handleActivate(apt.id)}
                        className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-[10px] font-bold px-3 py-1 rounded"
                      >
                        Activate (BR-021)
                      </Button>
                    )}
                    {apt.status === 'Active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedAppointmentForRevoke(apt);
                          setRevokeModalOpen(true);
                        }}
                        className="border-rose-200 text-rose-700 hover:bg-rose-50 text-[10px] font-bold px-3 py-1 rounded"
                      >
                        Revoke (WF-13)
                      </Button>
                    )}
                    {apt.status === 'Revoked' && (
                      <span className="text-[10px] text-slate-400 italic">Revoked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Commission Leader Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-stitch-primary" />
                <span>Commission Academic Leader (WF-13)</span>
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Faculty Legal Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Aster Desta Mengesha"
                  value={leaderName}
                  onChange={(e) => setLeaderName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Appointed Title</label>
                  <select
                    value={roleTitle}
                    onChange={(e: any) => setRoleTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  >
                    <option value="Department Head">Department Head (ACT-09)</option>
                    <option value="Head of Grade">Head of Grade (ACT-10)</option>
                    <option value="Academic Supervisor">Academic Supervisor</option>
                    <option value="Curriculum Coordinator">Curriculum Coordinator</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Department / Cohort</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Languages & Social Sciences"
                    value={departmentOrGrade}
                    onChange={(e) => setDepartmentOrGrade(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Term Start Date (IC-11)</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Term End Date (Mandatory)</label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                  />
                </div>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                <strong className="block mb-1 text-slate-800">BR-021 Mandate:</strong>
                Commissioning adds the leader to the draft registry. Activating the appointment empowers the actor with departmental review authorities in accordance with role matrices.
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <Button variant="outline" type="button" onClick={() => setModalOpen(false)} className="text-xs">
                  Cancel
                </Button>
                <Button type="submit" className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-5">
                  Commission Appointment
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Revocation Modal */}
      {revokeModalOpen && selectedAppointmentForRevoke && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600" />
              <span>Revoke Appointment: {selectedAppointmentForRevoke.appointmentRef}</span>
            </h3>

            <form onSubmit={handleRevokeSubmit} className="space-y-4 text-xs">
              <div className="bg-rose-50 p-3 rounded-xl border border-rose-200 text-rose-900 text-[11px]">
                You are revoking <strong>{selectedAppointmentForRevoke.leaderName}</strong> as{' '}
                <strong>{selectedAppointmentForRevoke.roleTitle}</strong>. Under statutory rule WF-13, an audited rationale is mandatory.
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Audited Revocation Rationale (Required)
                </label>
                <textarea
                  rows={3}
                  required
                  value={revocationReason}
                  onChange={(e) => setRevocationReason(e.target.value)}
                  placeholder="e.g. Sabbatical departure, term completion, or administrative rotation..."
                  className="w-full p-3 border border-slate-200 rounded-xl text-xs focus:ring-1 focus:ring-rose-500 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <Button variant="outline" type="button" onClick={() => setRevokeModalOpen(false)} className="text-xs">
                  Cancel
                </Button>
                <Button type="submit" className="bg-rose-600 hover:bg-rose-700 text-white text-xs px-5">
                  Confirm Revocation
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
