'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  PlusCircle,
  CheckCircle,
  Clock,
  ArrowRight,
  ShieldCheck,
  DoorOpen,
  Award,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { MatriculationApplicant } from '@/lib/registrar-data';

export default function RegistrarAdmissionsPage() {
  const { matriculationApplicants, sections, matriculateApplicant } = useRegistrarStore();

  const [selectedApplicant, setSelectedApplicant] = useState<MatriculationApplicant | null>(null);
  const [targetSectionId, setTargetSectionId] = useState<string>('');
  const [matriculationNotice, setMatriculationNotice] = useState<string | null>(null);

  const eligibleApplicants = matriculationApplicants.filter(
    (a) => a.matriculationStatus === 'EligibleForMatriculation'
  );
  const matriculatedScholars = matriculationApplicants.filter(
    (a) => a.matriculationStatus === 'Matriculated'
  );

  const handleMatriculateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApplicant || !targetSectionId) return;

    const sec = sections.find((s) => s.id === targetSectionId);
    matriculateApplicant(selectedApplicant.id, targetSectionId);
    setMatriculationNotice(
      `Scholar ${selectedApplicant.applicantName} successfully matriculated into ${sec?.sectionName} (IC-01). Permanent Student Code generated.`
    );
    setSelectedApplicant(null);
    setTargetSectionId('');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>Admissions Intake & Matriculation Gate · IC-01, BR-002</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Admissions Intake & Scholar Matriculation
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Converting screened prospective applicants into permanent enrolled scholars with unique lifetime student codes
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-stitch-gold/20 text-stitch-gold-900 border border-stitch-gold/40 text-xs font-bold">
            {eligibleApplicants.length} Awaiting Matriculation
          </span>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Sole institutional power to matriculate applicants into official enrolled students and generate permanent IC-01 Student Codes."
      />

      {matriculationNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {matriculationNotice}
          </span>
          <button onClick={() => setMatriculationNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Eligible Applicants Queue */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-stitch-gold-700" />
              <span>Admissions Officer Clearance Docket ({eligibleApplicants.length})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Screened by the responsible Admissions Officer (Awaiting assignment) with verified entrance exam results and registration fee settlement
            </p>
          </div>
        </div>

        {eligibleApplicants.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs">
            No applicants currently pending matriculation. All screened candidates processed.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {eligibleApplicants.map((app) => (
              <div
                key={app.id}
                className="p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{app.applicantName}</h4>
                    <div className="text-[11px] font-mono text-stitch-primary">
                      {app.applicationNumber} • Applied for: <strong>{app.appliedGrade}</strong>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Exam: {app.entranceExamScore}%
                  </span>
                </div>

                <div className="space-y-1 text-xs text-slate-600 bg-white p-3 rounded-lg border border-slate-200">
                  <div className="flex justify-between">
                    <span>Academic Stream:</span>
                    <strong className="text-slate-800">{app.stream}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Campus Preference:</span>
                    <span>{app.campusPreference}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold pt-1 border-t border-slate-100">
                    <span>Clearance Checks:</span>
                    <span>✓ Exam Passed • ✓ Fees Paid • ✓ Documents OK</span>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    size="sm"
                    onClick={() => {
                      setSelectedApplicant(app);
                      // default section for grade
                      const defaultSec = sections.find(
                        (s) => s.grade === app.appliedGrade && s.enrolledCount < s.capacityMax
                      );
                      if (defaultSec) setTargetSectionId(defaultSec.id);
                    }}
                    className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs px-4 flex items-center gap-1.5"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>Matriculate Scholar</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Matriculated History */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 pb-3 border-b border-slate-100">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Recently Matriculated Scholars Registry (Lifetime Permanent IDs)</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Applicant Name</th>
                <th className="py-2.5 px-3">Application Ref</th>
                <th className="py-2.5 px-3">Assigned Permanent ID</th>
                <th className="py-2.5 px-3">Assigned Section</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matriculatedScholars.map((sch) => (
                <tr key={sch.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-semibold text-slate-900">{sch.applicantName}</td>
                  <td className="py-3 px-3 font-mono text-slate-500">{sch.applicationNumber}</td>
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {sch.permanentStudentCodeAssigned}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-800">{sch.assignedSection}</td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Matriculated Active
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Matriculate Modal */}
      {selectedApplicant && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-stitch-primary" />
                <span>Matriculate Scholar & Mint Permanent ID</span>
              </h3>
              <button
                onClick={() => setSelectedApplicant(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleMatriculateSubmit} className="space-y-4 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                <div>Candidate: <strong>{selectedApplicant.applicantName}</strong></div>
                <div>Application Ref: <span className="font-mono">{selectedApplicant.applicationNumber}</span></div>
                <div>Grade Intake: <strong>{selectedApplicant.appliedGrade}</strong> ({selectedApplicant.stream})</div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Select Enrolling Section
                </label>
                <select
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  required
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-stitch-primary"
                >
                  <option value="">Select target section...</option>
                  {sections
                    .filter((s) => s.grade === selectedApplicant.appliedGrade)
                    .map((sec) => (
                      <option
                        key={sec.id}
                        value={sec.id}
                        disabled={sec.enrolledCount >= sec.capacityMax}
                      >
                        {sec.sectionName} — {sec.enrolledCount}/{sec.capacityMax} Enrolled
                      </option>
                    ))}
                </select>
              </div>

              <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 text-[11px] text-emerald-900 leading-relaxed">
                <strong className="block mb-1">Permanent Student ID Policy (IC-01):</strong>
                Submitting will allocate the scholar to the chosen section, mint an immutable permanent code (STD-2026-XXXX), and automatically issue digital ID credentials (MOD-14).
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedApplicant(null)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!targetSectionId}
                  className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-xs font-semibold px-5"
                >
                  Confirm Matriculation
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
