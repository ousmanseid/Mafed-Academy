'use client';

import React, { useState, useEffect } from 'react';
import { useDirectorStore } from '@/lib/use-director-store';
import {
  UserCheck,
  Plus,
  CheckCircle2,
  XCircle,
  Calendar,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function DirectorAppointmentsPage() {
  const {
    appointmentsWorkbench,
    loading,
    error,
    createAppointment,
    activateAppointment,
    endAppointment,
  } = useDirectorStore();

  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [employeeId, setEmployeeId] = useState('');
  const [appointmentType, setAppointmentType] = useState<'DepartmentHead' | 'HeadOfGrade'>('DepartmentHead');
  const [departmentId, setDepartmentId] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]!);
  const [endDate, setEndDate] = useState('2027-07-15');
  const [activateImmediately, setActivateImmediately] = useState(true);
  const [endingId, setEndingId] = useState<string | null>(null);
  const [endReason, setEndReason] = useState('');

  useEffect(() => {
    if (!employeeId && appointmentsWorkbench.employees.length > 0) {
      setEmployeeId(appointmentsWorkbench.employees[0]!.id);
    }
    if (!departmentId && appointmentsWorkbench.departments.length > 0) {
      setDepartmentId(appointmentsWorkbench.departments[0]!.id);
    }
    if (!gradeId && appointmentsWorkbench.grades.length > 0) {
      setGradeId(appointmentsWorkbench.grades[0]!.id);
    }
  }, [appointmentsWorkbench, employeeId, departmentId, gradeId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await createAppointment({
        employeeId,
        appointmentType,
        ...(appointmentType === 'DepartmentHead' ? { departmentId } : { gradeId }),
        startDate,
        endDate,
        activateImmediately,
      });
      setFeedback('Time-bounded leadership appointment recorded (WF-13 / EV-10).');
      setIsCreating(false);
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActivate = async (id: string) => {
    setFormError(null);
    try {
      await activateAppointment(id);
      setFeedback('Leadership appointment activated under ACT-03 authority.');
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to activate appointment.');
    }
  };

  const handleEndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!endingId || !endReason.trim()) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await endAppointment(endingId, endReason.trim());
      setFeedback('Appointment ended and access permissions dynamically revoked.');
      setEndingId(null);
      setEndReason('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to end appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Time-Bounded Leadership Governance · WF-13 / IC-11 / BR-021
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Department Head &amp; Head of Grade Appointments
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Confer or revoke time-bounded Department Head (ACT-09) and Head of Grade (ACT-10) roles upon existing Teachers without duplicating identity records.
          </p>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl text-xs font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4 mr-1.5 text-[#D99B26]" />
          {isCreating ? 'Cancel' : 'New Appointment'}
        </Button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-[#0C3B2E]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {(error || formError) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-xs font-bold text-red-700">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError || error}</span>
        </div>
      )}

      {isCreating && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Faculty Member</label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {appointmentsWorkbench.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Leadership Role</label>
              <select
                value={appointmentType}
                onChange={(e) => setAppointmentType(e.target.value as 'DepartmentHead' | 'HeadOfGrade')}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="DepartmentHead">DepartmentHead (ACT-09)</option>
                <option value="HeadOfGrade">HeadOfGrade (ACT-10)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                {appointmentType === 'DepartmentHead' ? 'Target Department' : 'Target Grade Cohort'}
              </label>
              {appointmentType === 'DepartmentHead' ? (
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {appointmentsWorkbench.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={gradeId}
                  onChange={(e) => setGradeId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {appointmentsWorkbench.grades.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Start Date</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">End Date (IC-11)</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input
                id="act-now"
                type="checkbox"
                checked={activateImmediately}
                onChange={(e) => setActivateImmediately(e.target.checked)}
              />
              <label htmlFor="act-now" className="text-xs font-medium text-slate-700">
                Activate immediately under ACT-03 sign-off
              </label>
            </div>
            <div className="md:col-span-3 flex justify-end">
              <Button type="submit" disabled={submitting} className="bg-[#0C3B2E] text-white text-xs font-bold px-6 cursor-pointer">
                {submitting ? 'Saving...' : 'Issue Leadership Appointment'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {endingId && (
        <Card className="p-6 bg-red-50/50 border-red-200 shadow-sm">
          <form onSubmit={handleEndSubmit} className="space-y-3">
            <h3 className="text-sm font-bold text-red-900">Document Reason for Ending / Revoking Appointment</h3>
            <Input
              value={endReason}
              onChange={(e) => setEndReason(e.target.value)}
              placeholder="e.g., End of academic term rotation or reassignment..."
              className="bg-white border-red-200"
              required
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={submitting} className="bg-red-700 text-white text-xs font-bold cursor-pointer">
                Confirm Revocation
              </Button>
              <Button type="button" variant="outline" onClick={() => setEndingId(null)} className="text-xs font-bold">
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && appointmentsWorkbench.appointments.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
          <span>Loading institutional leadership appointments...</span>
        </Card>
      ) : appointmentsWorkbench.appointments.length === 0 ? (
        <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
          No leadership appointments recorded yet.
        </Card>
      ) : (
        <div className="space-y-4">
          {appointmentsWorkbench.appointments.map((apt) => (
            <Card key={apt.id} className="p-5 bg-white border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <UserCheck className="w-4 h-4 text-[#0C3B2E]" />
                  <h3 className="text-base font-bold text-slate-900">
                    {apt.employeeName} ({apt.employeeCode})
                  </h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                    {apt.appointmentType}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      apt.status === 'Active'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {apt.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Scope: <strong>{apt.departmentName || apt.gradeName || 'Institution'}</strong>
                </p>
                <p className="text-[11px] font-mono text-slate-500 mt-1 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" /> {apt.startDate} → {apt.endDate}
                </p>
              </div>

              <div className="flex gap-2 shrink-0">
                {apt.status === 'Draft' && (
                  <Button size="sm" onClick={() => handleActivate(apt.id)} className="bg-emerald-600 text-white text-xs font-bold cursor-pointer">
                    <CheckCircle2 className="w-4 h-4 mr-1" /> Activate
                  </Button>
                )}
                {apt.status === 'Active' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEndingId(apt.id);
                      setEndReason('');
                    }}
                    className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold cursor-pointer"
                  >
                    <XCircle className="w-4 h-4 mr-1" /> End Term
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
