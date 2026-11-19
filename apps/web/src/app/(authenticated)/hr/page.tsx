'use client';

import React, { useState } from 'react';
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
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface StaffRecord {
  id: string;
  staffCode: string;
  fullName: string;
  department: string;
  roleTitle: string;
  employmentType: 'FULL_TIME' | 'CONTRACT' | 'PART_TIME';
  credentialStatus: 'VERIFIED' | 'PENDING_DOCUMENT';
}

interface LeaveRequest {
  id: string;
  staffName: string;
  staffCode: string;
  leaveType: 'ANNUAL' | 'SICK' | 'MATERNITY' | 'EMERGENCY';
  startDate: string;
  endDate: string;
  days: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

const INITIAL_STAFF: StaffRecord[] = [
  {
    id: 'st-01',
    staffCode: 'TCH-001',
    fullName: 'Alemayehu Hailemariam',
    department: 'Mathematics & STEM',
    roleTitle: 'Senior Teacher & Dept Head',
    employmentType: 'FULL_TIME',
    credentialStatus: 'VERIFIED',
  },
  {
    id: 'st-02',
    staffCode: 'TCH-002',
    fullName: 'Rahel Desta',
    department: 'Natural Sciences (Physics)',
    roleTitle: 'Assistant Teacher',
    employmentType: 'FULL_TIME',
    credentialStatus: 'VERIFIED',
  },
  {
    id: 'st-03',
    staffCode: 'TCH-003',
    fullName: 'Kassahun Wolde',
    department: 'Languages (English)',
    roleTitle: 'Teacher',
    employmentType: 'CONTRACT',
    credentialStatus: 'PENDING_DOCUMENT',
  },
];

const INITIAL_LEAVES: LeaveRequest[] = [
  {
    id: 'LV-2026-001',
    staffName: 'Rahel Desta',
    staffCode: 'TCH-002',
    leaveType: 'ANNUAL',
    startDate: '2026-11-25',
    endDate: '2026-11-27',
    days: 3,
    status: 'PENDING',
  },
  {
    id: 'LV-2026-002',
    staffName: 'Kassahun Wolde',
    staffCode: 'TCH-003',
    leaveType: 'EMERGENCY',
    startDate: '2026-11-21',
    endDate: '2026-11-22',
    days: 2,
    status: 'PENDING',
  },
];

export default function HrOfficerConsolePage() {
  const [staff, setStaff] = useState<StaffRecord[]>(INITIAL_STAFF);
  const [leaves, setLeaves] = useState<LeaveRequest[]>(INITIAL_LEAVES);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const handleLeaveDecision = (leaveId: string, decision: 'APPROVED' | 'REJECTED') => {
    setLeaves((prev) =>
      prev.map((l) => (l.id === leaveId ? { ...l, status: decision } : l))
    );
    setActionFeedback(`Leave request ${leaveId} has been ${decision}. Staff schedule updated.`);
  };

  const filteredStaff = staff.filter(
    (s) =>
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.staffCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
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
            <span className="text-2xl font-extrabold text-slate-900 font-heading">94</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Active</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            78 Faculty · 16 Operational & Support
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Credentials Verified</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">96.8%</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">Compliant</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-stitch-gold-700" />
            <span>MoE & Addis Ababa Bureau Verified</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Pending Leaves</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">
              {leaves.filter((l) => l.status === 'PENDING').length}
            </span>
            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">Review</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>WF-07 Faculty Leave Workflow</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Retention Rate</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">97.2%</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Annual</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Academic Year 2017 E.C.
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

      {/* Leave Approval Queue (WF-07) */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-stitch-gold-700" />
              Faculty & Staff Leave Requests (WF-07)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Review and determine submitted leave applications with coverage confirmation
            </p>
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {leaves.map((l) => (
            <div key={l.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-bold text-slate-900">{l.staffName}</span>
                  <span className="font-mono text-slate-500 text-[11px]">({l.staffCode})</span>
                  <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                    {l.leaveType}
                  </span>
                </div>
                <div className="text-slate-500 text-[11px] flex items-center gap-2">
                  <span>
                    Period: <strong className="text-slate-700">{l.startDate}</strong> to <strong className="text-slate-700">{l.endDate}</strong>
                  </span>
                  <span>•</span>
                  <span>Duration: <strong className="text-slate-700">{l.days} Days</strong></span>
                </div>
              </div>

              {l.status === 'PENDING' ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleLeaveDecision(l.id, 'APPROVED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-2xs"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLeaveDecision(l.id, 'REJECTED')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 bg-red-50 text-xs font-bold hover:bg-red-100"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              ) : (
                <span
                  className={
                    l.status === 'APPROVED'
                      ? 'px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold'
                      : 'px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-bold'
                  }
                >
                  {l.status}
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Staff Directory Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-stitch-gold-700" />
              Institutional Staff Directory (MOD-06)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Certified academic instructors, department heads, and administrative personnel
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search faculty by name or code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Staff Code</th>
                <th className="py-2.5 px-3">Full Legal Name</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Role Designation</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Credentials</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStaff.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {st.staffCode}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{st.fullName}</td>
                  <td className="py-3 px-3 text-slate-600">{st.department}</td>
                  <td className="py-3 px-3 text-slate-700 font-medium">{st.roleTitle}</td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                      {st.employmentType}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {st.credentialStatus === 'VERIFIED' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                        <Clock className="w-3.5 h-3.5" />
                        Pending
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
