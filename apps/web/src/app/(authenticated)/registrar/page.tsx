'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  GraduationCap,
  FileCheck,
  Search,
  CheckCircle,
  QrCode,
  ArrowRightLeft,
  ChevronRight,
  ShieldCheck,
  AlertTriangle,
  UserCheck,
  BookOpen,
  Award,
  Sparkles,
  ExternalLink,
  PlusCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { RegistrarStudent } from '@/lib/registrar-data';

export default function RegistrarConsolePage() {
  const {
    profile,
    students,
    sections,
    marksPackages,
    guardianRequests,
    matriculationApplicants,
    activateEnrollment,
    issueDigitalId,
  } = useRegistrarStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [selectedStudentForModal, setSelectedStudentForModal] = useState<RegistrarStudent | null>(null);

  const activeStudents = students.filter((s) => s.enrollmentStatus === 'Active');
  const pendingStudents = students.filter((s) => s.enrollmentStatus === 'Pending');
  const digitalIdCount = students.filter((s) => s.digitalIdIssued).length;
  const pendingGuardianLinks = guardianRequests.filter((r) => r.status === 'Pending').length;
  const eligibleApplicants = matriculationApplicants.filter((a) => a.matriculationStatus === 'EligibleForMatriculation').length;

  const filteredStudents = students.filter((s) => {
    const matchesSearch =
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.section.toLowerCase().includes(searchQuery.toLowerCase());

    if (gradeFilter === 'ALL') return matchesSearch;
    return matchesSearch && s.grade === gradeFilter;
  });

  const handleIssueIdCard = (studentCode: string) => {
    issueDigitalId(studentCode);
    setActionNotice(`Digital ID Card QR generated & cryptographic seal issued for student ${studentCode} (MOD-14).`);
  };

  const handleQuickActivate = (studentCode: string) => {
    activateEnrollment(studentCode);
    setActionNotice(`Enrollment activated for scholar ${studentCode} (UC-13, BR-002).`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>Academic Records, Enrollment & Student Credentials · ACT-04</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Registrar Official Docket
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Chief Registrar: <strong className="text-slate-700">{profile.fullName}</strong> • Official Seal:{' '}
            <span className="font-mono text-stitch-primary font-bold">{profile.officialSealNumber}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/registrar/admissions">
            <Button className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm">
              <PlusCircle className="w-4 h-4" />
              <span>Matriculate Intake ({eligibleApplicants})</span>
            </Button>
          </Link>
          <Link href="/registrar/transcripts">
            <Button variant="outline" className="border-stitch-border text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5">
              <Award className="w-4 h-4 text-stitch-gold-700" />
              <span>Certify Transcripts</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Privilege Banner (UP-2) */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Official student records, section placements, and graduation transcripts. Tuition receipt generation and fee modifications are restricted to Finance officers."
      />

      {/* Pending Action Alerts */}
      {(pendingStudents.length > 0 || pendingGuardianLinks > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pendingStudents.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <strong className="font-bold">{pendingStudents.length} Pending Enrollment Activations (UC-13)</strong>
                  <div className="text-[11px] text-amber-700">Awaiting official registrar activation for term entry.</div>
                </div>
              </div>
              <Link href="/registrar/students" className="px-3 py-1.5 bg-amber-600 text-white font-bold rounded-lg hover:bg-amber-700 transition-colors">
                Review Roster
              </Link>
            </div>
          )}

          {pendingGuardianLinks > 0 && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-3">
                <UserCheck className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <strong className="font-bold">{pendingGuardianLinks} Guardian Link Verification Requests</strong>
                  <div className="text-[11px] text-blue-700">Awaiting document inspection to unlock IC-04 portal access.</div>
                </div>
              </div>
              <Link href="/registrar/guardians" className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-700 transition-colors">
                Inspect Docket
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Registrar KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link href="/registrar/students" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Active Enrollment</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">{activeStudents.length}</span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Verified Active</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>{sections.length} Sections Active</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>

        <Link href="/registrar/id-cards" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Digital ID Cards</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">{digitalIdCount}</span>
              <span className="text-xs font-bold text-stitch-gold-700 bg-amber-50 px-2 py-0.5 rounded">
                {Math.round((digitalIdCount / students.length) * 100)}%
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span className="flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 text-slate-400" />
                MOD-14 QR Cryptographic Tokens
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>

        <Link href="/registrar/sections" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Section Capacity</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {sections.reduce((acc, s) => acc + s.enrolledCount, 0)} / {sections.reduce((acc, s) => acc + s.capacityMax, 0)}
              </span>
              <span className="text-xs font-bold text-sky-600 bg-sky-50 px-2 py-0.5 rounded">Balanced</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span className="flex items-center gap-1">
                <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />
                WF-02 Capacity Balancing
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>

        <Link href="/registrar/transcripts" className="block group">
          <Card className="p-5 bg-white border-stitch-border group-hover:border-stitch-primary transition-all shadow-xs">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Results Packages</span>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-2xl font-extrabold text-slate-900 font-heading">
                {marksPackages.filter((p) => p.status === 'Published').length} / {marksPackages.length}
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">Dual Sealed</span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2 flex items-center justify-between">
              <span>UC-27 Immutable Snapshots</span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-stitch-primary transition-colors" />
            </div>
          </Card>
        </Link>
      </div>

      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            {actionNotice}
          </span>
          <button onClick={() => setActionNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Student Roster Table */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs">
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
              <option value="Grade 8">Grade 8</option>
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
                    {std.studentCode}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{std.fullName}</td>
                  <td className="py-3 px-3">
                    <span className="font-semibold text-slate-700">{std.grade}</span>
                    <span className="text-slate-400 font-mono ml-1.5">({std.section})</span>
                  </td>
                  <td className="py-3 px-3 text-slate-600">{std.stream}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        std.enrollmentStatus === 'Active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : std.enrollmentStatus === 'Pending'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                          : 'bg-slate-100 text-slate-600'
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
                        type="button"
                        onClick={() => handleIssueIdCard(std.studentCode)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-stitch-gold-700 hover:underline"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Generate ID
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right space-x-1.5">
                    {std.enrollmentStatus === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => handleQuickActivate(std.studentCode)}
                        className="px-2 py-1 rounded bg-stitch-primary text-white text-[10px] font-bold hover:bg-stitch-primary-800"
                      >
                        Activate (UC-13)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedStudentForModal(std)}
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

      {/* Student Dossier Modal */}
      {selectedStudentForModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-stitch-primary text-white flex items-center justify-center font-bold text-lg">
                  {selectedStudentForModal.firstName[0]}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">{selectedStudentForModal.fullName}</h3>
                  <div className="text-xs text-slate-500 font-mono">
                    Permanent Student ID: <strong className="text-stitch-primary">{selectedStudentForModal.studentCode}</strong>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedStudentForModal(null)}
                className="text-slate-400 hover:text-slate-600 font-bold text-sm"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Grade & Section</span>
                <span className="font-semibold text-slate-800">{selectedStudentForModal.grade} • {selectedStudentForModal.section}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Academic Stream</span>
                <span className="font-semibold text-slate-800">{selectedStudentForModal.stream}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Homeroom Supervisor</span>
                <span className="font-semibold text-slate-800">{selectedStudentForModal.homeroomTeacher}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Campus Allocation</span>
                <span className="font-semibold text-slate-800">{selectedStudentForModal.campus}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Term Cumulative GPA</span>
                <span className="font-bold text-emerald-700">{selectedStudentForModal.cumulativeGpa}</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Attendance Rate</span>
                <span className="font-bold text-slate-800">{selectedStudentForModal.attendanceRatePct}%</span>
              </div>
              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100 col-span-2">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Guardian & Contact</span>
                <span className="font-semibold text-slate-800">
                  {selectedStudentForModal.guardianName} ({selectedStudentForModal.guardianRelationship}) • {selectedStudentForModal.guardianPhone}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedStudentForModal(null)}
                className="text-xs"
              >
                Close Dossier
              </Button>
              <Link href="/registrar/transcripts">
                <Button className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs">
                  Generate Transcript
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
