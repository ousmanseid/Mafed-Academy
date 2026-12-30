'use client';

import { promptDialog } from '@/components/ui/confirm-dialog';
import React, { useState } from 'react';
import { readable } from '@/lib/display-text';
import Link from '@/components/ui/link';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Users,
  Calendar,
  Search,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { HiringPath, StaffLine } from '@/components/dashboards/office-desks';
import { DashboardWelcome } from '@/components/layout/dashboard-welcome';
import { SCHOOL_EMAIL } from '@/lib/school-contact';

export default function HrOfficerConsolePage() {
  const {
    loading,
    error,
    refresh,
    employees,
    leaves,
    metrics,
    approveLeaveRequest,
    rejectLeaveRequest,
  } = useHrStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyLeaveId, setBusyLeaveId] = useState<string | null>(null);

  const handleLeaveDecision = async (leaveId: string, decision: 'APPROVED' | 'REJECTED') => {
    const reason = decision === 'REJECTED' ? await promptDialog({ title: 'Decline this leave request?', label: 'Reason', required: true, confirmLabel: 'Decline', tone: 'danger' }) : null;
    if (decision === 'REJECTED' && !reason) return;
    setBusyLeaveId(leaveId);
    setActionError(null);
    setActionFeedback(null);
    try {
      if (decision === 'APPROVED') {
        await approveLeaveRequest(leaveId);
      } else {
        await rejectLeaveRequest(leaveId, reason!);
      }
      setActionFeedback(`Leave request ${decision.toLowerCase()}.`);
      setTimeout(() => setActionFeedback(null), 3500);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record leave decision.');
    } finally {
      setBusyLeaveId(null);
    }
  };

  const filteredStaff = employees.filter(
    (s) =>
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.employeeCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.department.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <DashboardWelcome
        icon={Users}
        accent="green"
        actions={
          <Button
            variant="outline"
            onClick={() => void refresh(true)}
            className="text-xs font-bold rounded-xl gap-2 self-start sm:self-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        }
      />

      {(error || actionError) && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{actionError || error}</span>
        </div>
      )}

      <StaffLine metrics={metrics} loaded={Boolean(metrics.applicationsByStage)} />

      {metrics.smtpConfigured === false && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          Email is not set up, so messages from {SCHOOL_EMAIL} are waiting. Ask IT Support.
        </p>
      )}

      {actionFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{actionFeedback}</span>
          <button onClick={() => setActionFeedback(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
      {/* Leave Requests Docket (UC-39, WF-07) */}
      <Card className="min-w-0 p-6 bg-white border-stitch-border lg:col-span-2">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-stitch-gold-700" />
              Faculty &amp; Staff Leave Requests
            </h2>
          </div>
          <Badge variant="neutral">Pending Approval: {leaves.filter((l) => l.status === 'PENDING').length}</Badge>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {loading ? (
            <div className="py-8 flex justify-center text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : leaves.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              No leave requests yet.{' '}
              <Link href="/hr/leaves" className="text-[#0B1843] font-bold hover:underline">
                Open Leave Administration
              </Link>
            </div>
          ) : (
            [...leaves].sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING')).slice(0, 6).map((leave) => (
              <div key={leave.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{leave.employeeName}</span>
                    <span className="font-mono text-[11px] text-slate-500">({leave.employeeCode})</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {readable(leave.leaveType)}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        leave.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-800'
                          : leave.status === 'REJECTED'
                            ? 'bg-red-50 text-red-800'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {readable(leave.status)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {leave.startDate} to {leave.endDate} ({leave.daysCount} days) · Reason: {leave.reason}
                    {leave.substituteTeacher && ` · Substitute: ${leave.substituteTeacher}`}
                  </p>
                </div>

                {leave.status === 'PENDING' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      disabled={busyLeaveId === leave.id}
                      onClick={() => void handleLeaveDecision(leave.id, 'APPROVED')}
                      className="bg-[#0B1843] text-white hover:bg-[#0B1843]/90 text-xs font-bold rounded-lg px-3 py-1.5"
                    >
                      Approve
                    </Button>
                    <Button
                      disabled={busyLeaveId === leave.id}
                      onClick={() => void handleLeaveDecision(leave.id, 'REJECTED')}
                      variant="outline"
                      className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold rounded-lg px-3 py-1.5"
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
      <HiringPath metrics={metrics} loading={loading} />
      </div>

      {/* Staff Roster Snapshot */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-stitch-gold-700" />
              Faculty &amp; Staff Directory
            </h2>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search faculty..."
              className="pl-9 pr-4 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-hidden w-64"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="py-3 px-4">Staff ID</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Department &amp; Role</th>
                <th className="py-3 px-4">Contract</th>
                <th className="py-3 px-4">Credentials</th>
                <th className="py-3 px-4">Campus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    {loading ? 'Loading staff directory...' : 'No active employee records found.'}
                  </td>
                </tr>
              ) : (
                filteredStaff.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{s.employeeCode}</td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{s.fullName}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <span className="font-medium text-slate-900 block">{s.department}</span>
                      <span className="text-[11px] text-slate-500">{s.roleTitle}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-slate-700">{readable(s.employmentType)}</span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          s.credentialStatus === 'Verified'
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {readable(s.credentialStatus)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{s.campusAllocation}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
