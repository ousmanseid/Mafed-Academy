'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Award,
  FileCheck,
  CheckCircle,
  QrCode,
  Printer,
  ShieldCheck,
  Lock,
  Search,
  Sparkles,
  Download,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { MarksPackage, RegistrarStudent } from '@/lib/registrar-data';

export default function RegistrarTranscriptsPage() {
  const { profile, marksPackages, students, publishMarksPackage } = useRegistrarStore();

  const [selectedPackageForPublish, setSelectedPackageForPublish] = useState<MarksPackage | null>(null);
  const [selectedStudentForTranscript, setSelectedStudentForTranscript] = useState<RegistrarStudent | null>(null);
  const [publishSuccessNotice, setPublishSuccessNotice] = useState<string | null>(null);

  const handlePublish = (packageId: string) => {
    publishMarksPackage(packageId);
    setPublishSuccessNotice(
      `Package ${packageId} published officially (UC-27). Immutable cryptographic snapshot minted (IC-06).`
    );
    setSelectedPackageForPublish(null);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4" />
            <span>Dual-Certified Academic Records & Transcripts · MOD-09, IC-05, IC-06</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Official Results Publishing & Transcripts
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Authoritative results release, immutable snapshot certification (UC-27), and verified transcript generation
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Publication of GradeApproved marks packages into immutable academic records (IC-06). Alterations post-publication require formal Director appeal."
      />

      {publishSuccessNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {publishSuccessNotice}
          </span>
          <button onClick={() => setPublishSuccessNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Marks Packages Docket */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-stitch-gold-700" />
              <span>Marks Submission Packages Docket (UC-27, IC-05)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Packages dual-approved by Department Heads and Heads of Grade awaiting Registrar release
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <th className="py-2.5 px-3">Package Code</th>
                <th className="py-2.5 px-3">Cohort & Term</th>
                <th className="py-2.5 px-3">Academic Stream</th>
                <th className="py-2.5 px-3">Dept Head Approval</th>
                <th className="py-2.5 px-3">Grade Head Approval</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Registrar Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {marksPackages.map((pkg) => (
                <tr key={pkg.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-3 px-3 font-mono font-bold text-stitch-primary">
                    {pkg.packageCode}
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-semibold text-slate-800">{pkg.grade} ({pkg.section})</span>
                    <div className="text-[10px] text-slate-400">{pkg.term}</div>
                  </td>
                  <td className="py-3 px-3 text-slate-600">{pkg.stream}</td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                      {pkg.departmentHeadApprover}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                      {pkg.gradeHeadApprover}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        pkg.status === 'Published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200 animate-pulse'
                      }`}
                    >
                      {pkg.status === 'Published' ? 'Published & Sealed (IC-06)' : 'Ready for Registrar Release'}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    {pkg.status === 'GradeApproved' ? (
                      <Button
                        size="sm"
                        onClick={() => setSelectedPackageForPublish(pkg)}
                        className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-[11px] font-bold px-3 py-1 rounded-lg"
                      >
                        Publish & Seal (UC-27)
                      </Button>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-400">
                        Sealed: {pkg.cryptographicSealHash?.slice(0, 10)}...
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Official Transcript Generator Docket */}
      <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Printer className="w-4 h-4 text-stitch-gold-700" />
              <span>Certified Transcript & Leaving Certificate Issuance</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Select an active matriculated scholar to view or print official Ministry-certified academic transcript
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {students.map((std) => (
            <button
              key={std.id}
              onClick={() => setSelectedStudentForTranscript(std)}
              className="p-3.5 rounded-xl border border-slate-200 text-left hover:border-stitch-primary hover:bg-slate-50 transition-all space-y-1.5"
            >
              <div className="flex justify-between items-start">
                <span className="font-bold text-slate-900 text-xs">{std.fullName}</span>
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                  GPA {std.cumulativeGpa}
                </span>
              </div>
              <div className="text-[11px] font-mono text-stitch-primary font-semibold">{std.studentCode}</div>
              <div className="text-[10px] text-slate-500">{std.grade} • {std.section}</div>
            </button>
          ))}
        </div>
      </Card>

      {/* Confirmation Modal: Publish Results Package */}
      {selectedPackageForPublish && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
              <Lock className="w-5 h-5 text-stitch-primary" />
              <span>Confirm Official Results Release (UC-27, IC-06)</span>
            </h3>

            <p className="text-xs text-slate-600 leading-relaxed">
              You are about to officially publish the marks package for <strong>{selectedPackageForPublish.grade} ({selectedPackageForPublish.section})</strong> ({selectedPackageForPublish.totalStudents} scholars).
            </p>

            <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200 text-[11px] text-amber-800 space-y-1">
              <strong className="block font-bold">Immutable Academic Record Policy (IC-06):</strong>
              <div>• Upon publication, records are locked against unverified modification.</div>
              <div>• Transcripts immediately become accessible in authenticated Student and Parent portals.</div>
              <div>• Cryptographic verification seal stamped with Registrar Meseret Berhanu's key.</div>
            </div>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedPackageForPublish(null)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                onClick={() => handlePublish(selectedPackageForPublish.id)}
                className="bg-stitch-primary text-white text-xs font-semibold px-5"
              >
                Seal & Publish Now
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Official Transcript Modal */}
      {selectedStudentForTranscript && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-8 shadow-2xl border border-slate-200 space-y-6 max-h-[90vh] overflow-y-auto">
            {/* Transcript Letterhead */}
            <div className="text-center pb-4 border-b-2 border-slate-900 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                Federal Democratic Republic of Ethiopia • Ministry of Education
              </div>
              <h2 className="text-xl font-serif font-extrabold text-slate-900 tracking-wide">
                MAFED ACADEMY SECONDARY SCHOOL
              </h2>
              <div className="text-xs text-slate-600">
                Bole Bulbula & Saris Campuses, Addis Ababa • Official Academic Transcript
              </div>
            </div>

            {/* Scholar Metadata */}
            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Student Legal Name:</span>
                <span className="font-bold text-slate-900 text-sm">{selectedStudentForTranscript.fullName}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Permanent Student Code:</span>
                <span className="font-mono font-bold text-stitch-primary text-sm">{selectedStudentForTranscript.studentCode}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Class & Section:</span>
                <span className="font-semibold text-slate-800">{selectedStudentForTranscript.grade} ({selectedStudentForTranscript.section})</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Academic Stream:</span>
                <span className="font-semibold text-slate-800">{selectedStudentForTranscript.stream}</span>
              </div>
            </div>

            {/* Sample Academic Records Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Semester Coursework & Evaluation</h4>
              <table className="w-full text-left text-xs border border-slate-200">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="p-2">Subject Course</th>
                    <th className="p-2">Credits</th>
                    <th className="p-2">Assessment (20%)</th>
                    <th className="p-2">Midterm (30%)</th>
                    <th className="p-2">Final (50%)</th>
                    <th className="p-2">Total Score</th>
                    <th className="p-2">Grade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="p-2 font-semibold">Chemistry (STEM Lab)</td>
                    <td className="p-2">4</td>
                    <td className="p-2">18</td>
                    <td className="p-2">26</td>
                    <td className="p-2">44</td>
                    <td className="p-2 font-bold">88</td>
                    <td className="p-2 font-bold text-emerald-700">A</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold">Physics (STEM)</td>
                    <td className="p-2">4</td>
                    <td className="p-2">19</td>
                    <td className="p-2">28</td>
                    <td className="p-2">45</td>
                    <td className="p-2 font-bold">92</td>
                    <td className="p-2 font-bold text-emerald-700">A+</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold">Advanced Mathematics</td>
                    <td className="p-2">5</td>
                    <td className="p-2">17</td>
                    <td className="p-2">24</td>
                    <td className="p-2">41</td>
                    <td className="p-2 font-bold">82</td>
                    <td className="p-2 font-bold text-emerald-700">B+</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold">Biology (Cellular)</td>
                    <td className="p-2">4</td>
                    <td className="p-2">18</td>
                    <td className="p-2">27</td>
                    <td className="p-2">43</td>
                    <td className="p-2 font-bold">88</td>
                    <td className="p-2 font-bold text-emerald-700">A</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold">English Language</td>
                    <td className="p-2">3</td>
                    <td className="p-2">18</td>
                    <td className="p-2">27</td>
                    <td className="p-2">45</td>
                    <td className="p-2 font-bold">90</td>
                    <td className="p-2 font-bold text-emerald-700">A</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Registrar Official Seal & Sign-Off Block */}
            <div className="pt-4 border-t-2 border-slate-200 flex items-center justify-between">
              <div className="space-y-1">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Chief of Academic Records</div>
                <div className="font-serif font-bold text-slate-900">{profile.fullName}</div>
                <div className="text-[11px] font-mono text-stitch-primary">Seal: {profile.officialSealNumber}</div>
              </div>

              <div className="text-right space-y-1">
                <div className="inline-block p-2 border-2 border-slate-800 rounded-lg">
                  <QrCode className="w-12 h-12 text-slate-900" />
                </div>
                <div className="text-[9px] text-slate-400 font-mono">Scan for MoE Cryptographic Verification</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                variant="outline"
                onClick={() => setSelectedStudentForTranscript(null)}
                className="text-xs"
              >
                Close
              </Button>
              <Button
                onClick={() => window.print()}
                className="bg-stitch-primary text-white text-xs font-semibold px-4 flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Print Official Transcript</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
