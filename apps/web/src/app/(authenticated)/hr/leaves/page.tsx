'use client';

import React, { useState } from 'react';
import { useHrStore } from '@/lib/use-hr-store';
import {
  Clock,
  Calendar,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  UserCheck,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function HrLeavesPage() {
  const { leaves, approveLeaveRequest, rejectLeaveRequest } = useHrStore();
  const [rejectingLeaveId, setRejectingLeaveId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleApprove = (leaveId: string) => {
    approveLeaveRequest(leaveId);
    setFeedback(`Leave request ${leaveId} recorded locally as approved (not connected to a live service).`);
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleRejectSubmit = (leaveId: string) => {
    rejectLeaveRequest(leaveId, rejectionReason || 'Institutional staffing conflict during examination cycle.');
    setFeedback(`Leave request ${leaveId} rejected.`);
    setRejectingLeaveId(null);
    setRejectionReason('');
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Leave Governance · UC-39 / WF-07
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Staff Leave Administration & Substitute Balancing
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Review, evaluate, and approve annual, medical, emergency, and sabbatical research leave petitions.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Reject Modal */}
      {rejectingLeaveId && (
        <Card className="p-6 bg-white border border-red-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-red-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Record Leave Denial Rationale
            </h3>
            <button
              onClick={() => setRejectingLeaveId(null)}
              className="text-xs text-slate-400 hover:text-slate-600 font-bold"
            >
              Cancel
            </button>
          </div>

          <textarea
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            rows={3}
            placeholder="Specify reason for refusal (e.g. concurrent staff absence, scheduled exam invigilation)..."
            className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-hidden"
          />

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRejectingLeaveId(null)}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleRejectSubmit(rejectingLeaveId)}
              className="bg-red-700 hover:bg-red-800 text-white rounded-xl text-xs font-bold"
            >
              Confirm Leave Denial
            </Button>
          </div>
        </Card>
      )}

      {/* Leave Requests Grid */}
      <div className="space-y-4">
        {leaves.map((leave) => (
          <Card
            key={leave.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    {leave.leaveRef}
                  </span>
                  <span className="text-xs font-bold text-slate-900">{leave.employeeName}</span>
                  <span className="font-mono text-[11px] text-slate-400">({leave.employeeCode})</span>
                  <span className="text-[10px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                    {leave.leaveType}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      leave.status === 'APPROVED'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : leave.status === 'REJECTED'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {leave.status}
                  </span>
                </div>

                <div className="text-xs text-slate-600 pt-1 flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    Effective: <strong>{leave.startDate}</strong> to <strong>{leave.endDate}</strong> ({leave.daysCount} Working Days)
                  </span>
                </div>
              </div>

              {leave.status === 'PENDING' && (
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => handleApprove(leave.id)}
                    className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl px-3.5 py-1.5"
                  >
                    Approve Leave
                  </Button>
                  <Button
                    onClick={() => setRejectingLeaveId(leave.id)}
                    variant="outline"
                    className="text-red-700 border-red-200 hover:bg-red-50 text-xs font-bold rounded-xl px-3.5 py-1.5"
                  >
                    Deny
                  </Button>
                </div>
              )}
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-700 space-y-1">
              <div>
                <strong>Stated Reason:</strong> {leave.reason}
              </div>
              {leave.substituteTeacher && (
                <div className="text-emerald-900 flex items-center gap-1.5 pt-1">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Designated Homeroom / Subject Substitute: <strong>{leave.substituteTeacher}</strong></span>
                </div>
              )}
            </div>

            {leave.decidedBy && (
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 flex items-center justify-between">
                <span>Determined by: <strong>{leave.decidedBy}</strong></span>
                <span>Decision Date: {leave.decisionDate}</span>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
