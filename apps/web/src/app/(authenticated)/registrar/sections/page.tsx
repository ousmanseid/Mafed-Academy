'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Users,
  ArrowRightLeft,
  CheckCircle,
  AlertCircle,
  DoorOpen,
  MapPin,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';

export default function RegistrarSectionsPage() {
  const { sections, students, reassignSection } = useRegistrarStore();

  const [selectedSectionId, setSelectedSectionId] = useState<string>('ALL');
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [selectedStudentCode, setSelectedStudentCode] = useState<string>('');
  const [targetSectionId, setTargetSectionId] = useState<string>('');
  const [transferNotice, setTransferNotice] = useState<string | null>(null);

  const filteredSections = selectedSectionId === 'ALL'
    ? sections
    : sections.filter((s) => s.id === selectedSectionId);

  const activeStudentsForTransfer = students.filter((s) => s.enrollmentStatus === 'Active');

  const handleExecuteTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentCode || !targetSectionId) return;

    const student = students.find((s) => s.studentCode === selectedStudentCode);
    const targetSec = sections.find((s) => s.id === targetSectionId);

    if (student && targetSec) {
      reassignSection(selectedStudentCode, targetSectionId);
      setTransferNotice(
        `Scholar ${student.fullName} (${student.studentCode}) successfully transferred to ${targetSec.sectionName} (WF-02). Capacity rebalanced.`
      );
      setTransferModalOpen(false);
      setSelectedStudentCode('');
      setTargetSectionId('');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <BookOpen className="w-4 h-4" />
            <span>Classroom Capacity & Section Governance · WF-02</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Section Allocations & Classroom Capacity
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Balancing scholar allocations across academic streams, assigned homeroom supervisors, and physical room limits
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => setTransferModalOpen(true)}
            className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-sm"
          >
            <ArrowRightLeft className="w-4 h-4" />
            <span>Transfer Scholar Between Sections</span>
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Section roster balancing and student transfers. Direct grade input remains delegated to classroom teachers (IC-05)."
      />

      {transferNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {transferNotice}
          </span>
          <button onClick={() => setTransferNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Sections Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {sections.map((sec) => {
          const pct = Math.round((sec.enrolledCount / sec.capacityMax) * 100);
          const isFull = sec.enrolledCount >= sec.capacityMax;

          return (
            <Card key={sec.id} className="p-5 bg-white border-stitch-border shadow-xs space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{sec.grade}</span>
                  <h3 className="text-lg font-bold text-slate-900">{sec.sectionName}</h3>
                  <div className="text-xs text-stitch-gold-700 font-medium">{sec.stream}</div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    isFull
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {isFull ? 'Capacity Full' : 'Open'}
                </span>
              </div>

              {/* Progress bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-slate-500">Scholar Enrollment:</span>
                  <span className="font-bold text-slate-800 font-mono">
                    {sec.enrolledCount} / {sec.capacityMax} ({pct}%)
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 rounded-full ${
                      isFull ? 'bg-rose-500' : pct > 85 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(pct, 100)}%` }}
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <DoorOpen className="w-4 h-4 text-slate-400" />
                  <span>Physical Venue: <strong>{sec.roomNumber}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  <span>Campus: {sec.campus}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-slate-400" />
                  <span>Homeroom: <strong>{sec.homeroomTeacher}</strong></span>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Transfer Scholar Modal */}
      {transferModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-stitch-primary" />
                <span>Scholar Section Reallocation (WF-02)</span>
              </h3>
              <button
                onClick={() => setTransferModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleExecuteTransfer} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Select Scholar to Transfer
                </label>
                <select
                  value={selectedStudentCode}
                  onChange={(e) => setSelectedStudentCode(e.target.value)}
                  required
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-stitch-primary"
                >
                  <option value="">Choose scholar from active registry...</option>
                  {activeStudentsForTransfer.map((std) => (
                    <option key={std.studentCode} value={std.studentCode}>
                      {std.fullName} ({std.studentCode}) — Currently in {std.section}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Target Destination Section
                </label>
                <select
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  required
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-stitch-primary"
                >
                  <option value="">Select target section...</option>
                  {sections.map((sec) => (
                    <option
                      key={sec.id}
                      value={sec.id}
                      disabled={sec.enrolledCount >= sec.capacityMax}
                    >
                      {sec.sectionName} ({sec.grade}) — {sec.enrolledCount}/{sec.capacityMax} Enrolled{' '}
                      {sec.enrolledCount >= sec.capacityMax ? '(FULL)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-[11px] text-slate-600 leading-relaxed">
                <strong className="text-slate-800 block mb-1">Capacity Balancing Policy (WF-02):</strong>
                Upon submission, the scholar's section association, timetable mappings, and homeroom supervisor assignment will immediately synchronize across the system.
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setTransferModalOpen(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!selectedStudentCode || !targetSectionId}
                  className="bg-stitch-primary text-white text-xs font-semibold px-5"
                >
                  Confirm Reallocation
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
