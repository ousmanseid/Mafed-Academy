'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  Filter,
  CheckCircle,
  AlertTriangle,
  QrCode,
  ArrowRightLeft,
  UserCheck,
  UserX,
  FileText,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { RegistrarStudent } from '@/lib/registrar-data';

export default function RegistrarStudentsPage() {
  const { students, activateEnrollment, transferOutStudent, withdrawStudent, issueDigitalId } =
    useRegistrarStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedStudent, setSelectedStudent] = useState<RegistrarStudent | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.section.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesGrade = gradeFilter === 'ALL' || s.grade === gradeFilter;
    const matchesStatus = statusFilter === 'ALL' || s.enrollmentStatus === statusFilter;

    return matchesSearch && matchesGrade && matchesStatus;
  });

  const handleActivate = (studentCode: string) => {
    activateEnrollment(studentCode);
    setFeedbackNotice(`Student ${studentCode} enrollment recorded locally as active (not connected to a live service).`);
  };

  const handleTransferOut = (studentCode: string) => {
    transferOutStudent(studentCode);
    setFeedbackNotice(`Student ${studentCode} recorded as Transferred Out (WF-18).`);
  };

  const handleWithdraw = (studentCode: string) => {
    withdrawStudent(studentCode);
    setFeedbackNotice(`Student ${studentCode} officially withdrawn from academic registry.`);
  };

  const handleIssueId = (studentCode: string) => {
    issueDigitalId(studentCode);
    setFeedbackNotice(`Digital ID Card generated for ${studentCode} (MOD-14).`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Users className="w-4 h-4" />
            <span>Master Student Information Registry · MOD-04</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Student Roster & Enrollment Governance
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Permanent Student ID records (IC-01), enrollment lifecycle state machine (UC-13, WF-18), and guardian verification
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/registrar/sections">
            <Button variant="outline" className="text-xs border-stitch-border">
              <ArrowRightLeft className="w-4 h-4 mr-1 text-slate-600" />
              Manage Section Allocations
            </Button>
          </Link>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Student status transitions and record verification. Permanent student IDs cannot be modified once generated (IC-01)."
      />

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Roster Card */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        {/* Filter Toolbar */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by permanent ID, name, section..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Grades</option>
              <option value="Grade 8">Grade 8</option>
              <option value="Grade 9">Grade 9</option>
              <option value="Grade 10">Grade 10</option>
              <option value="Grade 11">Grade 11</option>
              <option value="Grade 12">Grade 12</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Lifecycle Statuses</option>
              <option value="Active">Active</option>
              <option value="Pending">Pending Activation (UC-13)</option>
              <option value="Repeating">Repeating</option>
              <option value="TransferredOut">Transferred Out (WF-18)</option>
              <option value="Withdrawn">Withdrawn</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Permanent ID</th>
                <th className="py-2.5 px-3">Scholar Legal Name</th>
                <th className="py-2.5 px-3">Grade & Section</th>
                <th className="py-2.5 px-3">Academic Stream</th>
                <th className="py-2.5 px-3">Enrollment Status</th>
                <th className="py-2.5 px-3">Digital ID</th>
                <th className="py-2.5 px-3">Guardian Link</th>
                <th className="py-2.5 px-3 text-right">Lifecycle Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((std) => (
                <tr key={std.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {std.studentCode}
                  </td>
                  <td className="py-3 px-3">
                    <button
                      onClick={() => setSelectedStudent(std)}
                      className="font-semibold text-slate-900 hover:text-stitch-primary text-left"
                    >
                      {std.fullName}
                    </button>
                    <div className="text-[10px] text-slate-400">DOB: {std.dateOfBirth}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-semibold text-slate-800">{std.grade}</span>
                    <span className="text-slate-400 font-mono ml-1">({std.section})</span>
                  </td>
                  <td className="py-3 px-3 text-slate-600">{std.stream}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        std.enrollmentStatus === 'Active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : std.enrollmentStatus === 'Pending'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                          : std.enrollmentStatus === 'Repeating'
                          ? 'bg-purple-50 text-purple-700 border border-purple-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {std.enrollmentStatus}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {std.digitalIdIssued ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Issued
                      </span>
                    ) : (
                      <button
                        onClick={() => handleIssueId(std.studentCode)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-gold-700 hover:underline"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Generate ID
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        std.guardianLinkStatus === 'Verified'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {std.guardianLinkStatus}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                    {std.enrollmentStatus === 'Pending' && (
                      <button
                        onClick={() => handleActivate(std.studentCode)}
                        className="px-2.5 py-1 bg-stitch-primary text-white text-[10px] font-bold rounded-lg hover:bg-stitch-primary-800"
                        title="Activate Student (UC-13)"
                      >
                        Activate
                      </button>
                    )}
                    {std.enrollmentStatus === 'Active' && (
                      <>
                        <button
                          onClick={() => handleTransferOut(std.studentCode)}
                          className="px-2 py-1 bg-slate-100 text-slate-700 text-[10px] font-bold rounded-lg hover:bg-slate-200"
                          title="Transfer Out (WF-18)"
                        >
                          Transfer Out
                        </button>
                        <button
                          onClick={() => handleWithdraw(std.studentCode)}
                          className="px-2 py-1 bg-rose-50 text-rose-700 text-[10px] font-bold rounded-lg hover:bg-rose-100"
                          title="Formal Withdrawal"
                        >
                          Withdraw
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => setSelectedStudent(std)}
                      className="px-2.5 py-1 border border-slate-200 text-slate-600 text-[10px] font-semibold rounded-lg hover:bg-slate-50"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Detailed Student Dossier Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-stitch-primary text-white flex items-center justify-center font-bold text-xl">
                  {selectedStudent.firstName[0]}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{selectedStudent.fullName}</h3>
                  <div className="text-xs text-slate-500 font-mono">
                    Permanent Code: <strong className="text-stitch-primary">{selectedStudent.studentCode}</strong>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedStudent(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Grade & Section</span>
                <span className="font-semibold text-slate-800">{selectedStudent.grade} • {selectedStudent.section}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Academic Stream</span>
                <span className="font-semibold text-slate-800">{selectedStudent.stream}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Cumulative GPA</span>
                <span className="font-bold text-emerald-700">{selectedStudent.cumulativeGpa}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Attendance Rate</span>
                <span className="font-bold text-slate-800">{selectedStudent.attendanceRatePct}%</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 col-span-2">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Guardian Information</span>
                <span className="font-semibold text-slate-800">
                  {selectedStudent.guardianName} ({selectedStudent.guardianRelationship}) • {selectedStudent.guardianPhone}
                </span>
                <div className="text-[10px] text-slate-500 mt-1">
                  Portal Link Status: <strong className="text-stitch-primary">{selectedStudent.guardianLinkStatus}</strong>
                </div>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 col-span-2">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Digital ID & Cryptographic QR Token</span>
                <span className="font-mono text-slate-700 text-[11px] block truncate">
                  Serial: {selectedStudent.digitalIdCardSerial || 'Not Generated'} • Hash: {selectedStudent.digitalIdQrHash || 'None'}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <Button variant="outline" onClick={() => setSelectedStudent(null)} className="text-xs">
                Close
              </Button>
              <Link href="/registrar/transcripts">
                <Button className="bg-stitch-primary text-white text-xs">
                  Official Transcript
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
