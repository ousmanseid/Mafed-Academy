'use client';

import React, { useState } from 'react';
import {
  Users,
  GraduationCap,
  FileCheck,
  Search,
  Filter,
  CheckCircle,
  QrCode,
  ArrowRightLeft,
  ChevronRight,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface StudentRosterEntry {
  id: string;
  studentId: string;
  fullName: string;
  grade: string;
  section: string;
  stream: string;
  status: 'ACTIVE' | 'ON_LEAVE' | 'PROBATION';
  idCardIssued: boolean;
}

const INITIAL_STUDENTS: StudentRosterEntry[] = [
  {
    id: '1',
    studentId: 'STD-2024-0019',
    fullName: 'Dawit Alemu Haile',
    grade: 'Grade 11',
    section: '11-A',
    stream: 'Natural Science STEM',
    status: 'ACTIVE',
    idCardIssued: true,
  },
  {
    id: '2',
    studentId: 'STD-2024-0042',
    fullName: 'Selamawit Tadesse Mengistu',
    grade: 'Grade 10',
    section: '10-B',
    stream: 'Foundation Secondary',
    status: 'ACTIVE',
    idCardIssued: true,
  },
  {
    id: '3',
    studentId: 'STD-2024-0088',
    fullName: 'Yared Getachew Bekele',
    grade: 'Grade 12',
    section: '12-C',
    stream: 'Social Science',
    status: 'ACTIVE',
    idCardIssued: false,
  },
  {
    id: '4',
    studentId: 'STD-2024-0104',
    fullName: 'Bethlehem Solomon Assefa',
    grade: 'Grade 9',
    section: '9-A',
    stream: 'Foundation Secondary',
    status: 'ACTIVE',
    idCardIssued: true,
  },
];

export default function RegistrarConsolePage() {
  const [students, setStudents] = useState<StudentRosterEntry[]>(INITIAL_STUDENTS);
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.studentId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.section.toLowerCase().includes(searchQuery.toLowerCase());

    if (gradeFilter === 'ALL') return matchesSearch;
    return matchesSearch && s.grade === gradeFilter;
  });

  const handleIssueIdCard = (studentId: string) => {
    setStudents((prev) =>
      prev.map((s) => (s.studentId === studentId ? { ...s, idCardIssued: true } : s))
    );
    setActionNotice(`Digital ID Card QR generated & cryptographic seal issued for student ${studentId} (MOD-14).`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <GraduationCap className="w-4 h-4" />
          <span>Academic Records, Enrollment & Student Credentials · ACT-04</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Registrar Official Docket
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Student roster governance, section allocation, digital ID issuance, and official transcript certification
        </p>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Official student records, section placements, and graduation transcripts. Tuition receipt generation and fee modifications are restricted to Finance officers."
      />

      {/* Registrar KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Enrollment</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">1,240</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Verified</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            32 Sections across Grades 9-12
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Digital ID Cards</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">1,215</span>
            <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">98.0%</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <QrCode className="w-3.5 h-3.5 text-slate-400" />
            <span>MOD-14 QR Verification Active</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Section Transfers</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">6</span>
            <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">This Term</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center gap-1">
            <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />
            <span>WF-02 Section Reallocation</span>
          </div>
        </Card>

        <Card className="p-5 bg-white border-stitch-border">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Transcripts Certified</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold text-slate-900 font-heading">418</span>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Dual Signed</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            MoE Compliant Academic Record
          </div>
        </Card>
      </div>

      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{actionNotice}</span>
          <button onClick={() => setActionNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Student Roster Table */}
      <Card className="p-6 bg-white border-stitch-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-stitch-gold-700" />
              Official Student Registration Roster (MOD-04)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified matriculated students with section placement and credential state
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by student ID or name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
              />
            </div>

            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white text-slate-700 focus:outline-none"
            >
              <option value="ALL">All Grades</option>
              <option value="Grade 9">Grade 9</option>
              <option value="Grade 10">Grade 10</option>
              <option value="Grade 11">Grade 11</option>
              <option value="Grade 12">Grade 12</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Student ID</th>
                <th className="py-2.5 px-3">Full Legal Name</th>
                <th className="py-2.5 px-3">Grade & Section</th>
                <th className="py-2.5 px-3">Academic Stream</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">ID Card</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((std) => (
                <tr key={std.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {std.studentId}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{std.fullName}</td>
                  <td className="py-3 px-3">
                    <span className="font-semibold text-slate-700">{std.grade}</span>
                    <span className="text-slate-400 font-mono ml-1.5">({std.section})</span>
                  </td>
                  <td className="py-3 px-3 text-slate-600">{std.stream}</td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      {std.status}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    {std.idCardIssued ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Issued
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleIssueIdCard(std.studentId)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-gold-700 hover:underline"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Generate ID
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <button
                      type="button"
                      className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                    >
                      Official Dossier
                    </button>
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
