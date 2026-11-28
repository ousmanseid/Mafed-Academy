'use client';

import React, { useState, useEffect } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  CalendarX2,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Plus,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrLeavesPage() {
  const {
    leaves,
    employees,
    loading,
    error,
    createLeaveRequest,
    approveLeaveRequest,
    rejectLeaveRequest,
  } = useHrStore();

  const [isCreating, setIsCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Create leave form state
  const [employeeId, setEmployeeId] = useState('');
  const [leaveType, setLeaveType] = useState('Annual');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]!);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]!);
  const [reason, setReason] = useState('');

  // Approve substitute map & reject modal state
  const [substitutes, setSubstitutes] = useState<Record<string, string>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    if (!employeeId && employees.length > 0) {
      setEmployeeId(employees[0]!.id);
    }
  }, [employees, employeeId]);

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !reason.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await createLeaveRequest({
        employeeId,
        leaveType,
        startDate,
        endDate,
        reason: reason.trim(),
      });
      setFeedback('Leave request submitted and persisted to PostgreSQL.');
      setIsCreating(false);
      setReason('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (leaveId: string) => {
    setFormError(null);
    try {
      await approveLeaveRequest(leaveId, substitutes[leaveId] || undefined);
      setFeedback('Leave request approved in PostgreSQL and notification dispatched.');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to approve leave request.');
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingId || !rejectReason.trim()) return;

    setSubmitting(true);
    setFormError(null);
    try {
      await rejectLeaveRequest(rejectingId, rejectReason.trim());
      setFeedback('Leave request rejected with documented reason.');
      setRejectingId(null);
      setRejectReason('');
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to reject leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Leave &amp; Absence Governance · MOD-11 / UC-39
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Faculty Leave &amp; Absence Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Review employee leave requests, assign classroom substitutes, and enforce documented approval workflows.
          </p>
        </div>

        <Button
          onClick={() => setIsCreating((prev) => !prev)}
          className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4 text-[#D99B26]" />
          <span>{isCreating ? 'Cancel' : 'Log Leave Request'}</span>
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

      {/* Create Leave Form */}
      {isCreating && (
        <Card className="p-6 bg-white border-emerald-200 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <CalendarX2 className="w-4 h-4 text-[#0C3B2E]" />
            <span>Submit Staff Leave Request</span>
          </h2>
          <form onSubmit={handleCreateLeave} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Staff Member</label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium bg-white"
              >
                <option value="Annual">Annual</option>
                <option value="Sick">Sick</option>
                <option value="Maternity">Maternity</option>
                <option value="Paternity">Paternity</option>
                <option value="Emergency">Emergency</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Start Date</label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">End Date</label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Justification / Notes</label>
              <Input
                placeholder="Reason for leave request..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                disabled={submitting || !employeeId}
                className="w-full h-10 bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl cursor-pointer"
              >
                {submitting ? 'Submitting...' : 'Submit Leave Request'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Reject Reason Modal */}
      {rejectingId && (
        <Card className="p-6 bg-red-50/50 border-red-200 shadow-sm">
          <form onSubmit={handleRejectSubmit} className="space-y-4">
            <h3 className="text-sm font-bold text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              <span>Document Leave Rejection Rationale</span>
            </h3>
            <Input
              placeholder="e.g., Overlapping invigilation duty during Grade 12 midterms..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="bg-white border-red-200"
              required
            />
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={submitting} className="bg-red-700 hover:bg-red-800 text-white text-xs font-bold">
                {submitting ? 'Saving...' : 'Confirm Denial'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRejectingId(null)}
                className="text-xs font-bold"
              >
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Leaves Queue */}
      <div className="space-y-4">
        {loading && leaves.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0C3B2E]" />
            <span>Loading leave requests from database...</span>
          </Card>
        ) : leaves.length === 0 ? (
          <Card className="p-8 bg-white border-slate-200 text-center text-sm text-slate-500">
            No leave requests have been logged yet.
          </Card>
        ) : (
          leaves.map((lv) => (
            <Card key={lv.id} className="p-5 bg-white border-slate-200 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-slate-500">{lv.id.slice(0, 8)}</span>
                    <h3 className="text-base font-bold text-slate-900">{lv.employeeName}</h3>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${lv.status === 'APPROVED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : lv.status === 'REJECTED'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                    >
                      {lv.status}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-700 mt-1">
                    <strong>{lv.leaveType}</strong> · {lv.department}
                  </p>
                  <p className="text-xs text-slate-600 mt-2 italic">"{lv.reason}"</p>
                  <p className="text-[11px] font-mono text-slate-500 mt-2 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Duration: {lv.startDate} → {lv.endDate}
                  </p>
                  {lv.substituteTeacher && (
                    <p className="text-[11px] font-medium text-[#0C3B2E] mt-1">
                      Substitute Assigned: <strong>{lv.substituteTeacher}</strong>
                    </p>
                  )}
                  {lv.decisionReason && (
                    <p className="text-[11px] text-red-700 mt-1">
                      Decision Note: {lv.decisionReason}
                    </p>
                  )}
                </div>

                {lv.status === 'PENDING' && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <select
                      aria-label="Optional substitute teacher"
                      value={substitutes[lv.id] || ''}
                      onChange={(e) =>
                        setSubstitutes((prev) => ({ ...prev, [lv.id]: e.target.value }))
                      }
                      className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs bg-white"
                    >
                      <option value="">No Substitute Selected</option>
                      {employees
                        .filter((emp) => emp.id !== lv.employeeId)
                        .map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            Sub: {emp.fullName}
                          </option>
                        ))}
                    </select>
                    <Button
                      onClick={() => handleApprove(lv.id)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Approve</span>
                    </Button>
                    <Button
                      onClick={() => {
                        setRejectingId(lv.id);
                        setRejectReason('');
                      }}
                      variant="outline"
                      className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Deny</span>
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
