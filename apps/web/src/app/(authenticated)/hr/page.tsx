'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Users,
  Briefcase,
  FileText,
  Calendar,
  CheckCircle,
  XCircle,
  Search,
  Filter,
  Clock,
  Award,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

export default function HrOfficerConsolePage() {
  const { employees, leaves, metrics, approveLeaveRequest, rejectLeaveRequest } = useHrStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const handleLeaveDecision = (leaveId: string, decision: 'APPROVED' | 'REJECTED') => {
    if (decision === 'APPROVED') {
      approveLeaveRequest(leaveId);
    } else {
      rejectLeaveRequest(leaveId, 'Institutional substitute coverage unavailable for requested dates.');
    }
    setActionFeedback(`Leave request ${leaveId} has been ${decision}. Staff schedule updated.`);
    setTimeout(() => setActionFeedback(null), 3500);
  };

  const filteredStaff = employees.filter(
    (s) =>
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.employeeCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.department.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Briefcase className="w-4 h-4" />
          <span>Human Resources & Faculty Lifecycle · ACT-06</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Human Resources Officer Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Faculty contracts, credentials verification, leave requests processing, and staff directory management
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_06}
        customNotice="HR Officer Authority: Staff records, contracts, leave approvals, and pedagogical credentials. Student grades and institutional fee collections remain restricted."
      />

      {/* HR KPI Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Staff</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{metrics.totalStaffCount}</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
            <span>Full-time: {metrics.fullTimeCount}</span>
            <span>Contract: {metrics.contractCount}</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Vacancies</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{metrics.activeVacanciesCount}</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">Recruiting</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            WF-05 Pipeline Active
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Pending Leaves</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{metrics.pendingLeavesCount}</span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Action Req</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            UC-39 Substitute Review
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Faculty Retention</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">{metrics.facultyRetentionPct}%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Annual</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            City Benchmark: 88.5%
          </div>
        </Card>
      </div>

      {actionFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{actionFeedback}</span>
          <button onClick={() => setActionFeedback(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Leave Requests Docket (UC-39, WF-07) */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-stitch-gold-700" />
              Faculty & Staff Leave Requests Docket (UC-39, WF-07)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Review, substitute-balance, and approve staff statutory and emergency leaves
            </p>
          </div>
          <Badge variant="neutral">Pending Approval: {leaves.filter((l) => l.status === 'PENDING').length}</Badge>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {leaves.map((leave) => (
            <div key={leave.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{leave.employeeName}</span>
                  <span className="font-mono text-[11px] text-slate-400">({leave.employeeCode})</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {leave.leaveType}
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
                    {leave.status}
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
                    onClick={() => handleLeaveDecision(leave.id, 'APPROVED')}
                    className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-lg px-3 py-1.5"
                  >
                    Approve
                  </Button>
                  <Button
                    onClick={() => handleLeaveDecision(leave.id, 'REJECTED')}
                    variant="outline"
                    className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold rounded-lg px-3 py-1.5"
                  >
                    Reject
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Staff Roster Snapshot */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-stitch-gold-700" />
              Faculty & Staff Directory (MOD-11)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Active staff master records, contracts, and pedagogical credentials
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search faculty..."
              className="pl-9 pr-4 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-hidden w-64"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="py-3 px-4">Staff Code</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Department & Role</th>
                <th className="py-3 px-4">Contract</th>
                <th className="py-3 px-4">Credentials</th>
                <th className="py-3 px-4">Campus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-sans">
              {filteredStaff.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 font-mono font-bold text-slate-900">{s.employeeCode}</td>
                  <td className="py-3 px-4 font-semibold text-slate-800">{s.fullName}</td>
                  <td className="py-3 px-4 text-slate-600">
                    <span className="font-medium text-slate-900 block">{s.department}</span>
                    <span className="text-[11px] text-slate-500">{s.roleTitle}</span>
                  </td>
                  <td className="py-3 px-4">
                    <span className="font-semibold text-slate-700">{s.employmentType}</span>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        s.credentialStatus === 'Verified'
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {s.credentialStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-600">{s.campusAllocation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
