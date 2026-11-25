'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  QrCode,
  CheckCircle,
  AlertCircle,
  Printer,
  Search,
  ShieldCheck,
  RotateCw,
  ExternalLink,
  CreditCard,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useRegistrarStore } from '@/lib/use-registrar-store';
import { RegistrarStudent } from '@/lib/registrar-data';

export default function RegistrarIdCardsPage() {
  const { students, issueDigitalId, profile } = useRegistrarStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudentForCard, setSelectedStudentForCard] = useState<RegistrarStudent | null>(
    students[0] || null
  );
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  const filteredStudents = students.filter(
    (s) =>
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.studentCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (s.digitalIdCardSerial && s.digitalIdCardSerial.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const handleGenerateId = (studentCode: string) => {
    issueDigitalId(studentCode);
    setFeedbackNotice(`Cryptographic Digital ID issued for scholar ${studentCode} (MOD-14).`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <QrCode className="w-4 h-4" />
            <span>Digital ID Card Issuance & Cryptographic Seal · MOD-14</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Student ID Cards Registry & Minting
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Issuing verifiable digital student identity cards with permanent cryptographic QR hashes
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => window.print()}
            variant="outline"
            className="text-xs border-stitch-border flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Print Batch Queue</span>
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Digital Student ID issuance and QR cryptographic seals (MOD-14). Replacement ID cards require invalidation of previous card serial."
      />

      {feedbackNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between shadow-xs">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            {feedbackNotice}
          </span>
          <button onClick={() => setFeedbackNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Grid: Card Live Preview & Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: ID Card Visual Preview (1 Col) */}
        <div className="space-y-4">
          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-stitch-gold-700" />
              <span>Official Digital ID Preview</span>
            </h3>

            {selectedStudentForCard ? (
              <div className="bg-gradient-to-br from-stitch-primary to-[#06241c] text-white rounded-2xl p-5 shadow-xl border border-stitch-primary-700/60 space-y-4 relative overflow-hidden">
                {/* Background decorative watermark */}
                <div className="absolute right-0 top-0 translate-x-6 -translate-y-6 w-32 h-32 rounded-full bg-stitch-gold/10 blur-xl pointer-events-none" />

                {/* Card Header */}
                <div className="flex items-center justify-between border-b border-white/20 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded bg-stitch-gold flex items-center justify-center font-serif font-black text-stitch-primary text-xs">
                      M
                    </div>
                    <div>
                      <span className="block font-serif font-black text-xs tracking-wider text-white uppercase">
                        MAFED ACADEMY
                      </span>
                      <span className="block text-[8px] tracking-widest text-[#D99B26] font-mono">
                        STUDENT IDENTITY CARD
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono bg-white/20 px-2 py-0.5 rounded text-white font-semibold">
                    {selectedStudentForCard.grade}
                  </span>
                </div>

                {/* Photo & Details */}
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-xl bg-slate-800/80 border-2 border-stitch-gold/60 flex items-center justify-center text-white font-bold text-xl shrink-0 shadow-inner">
                    {selectedStudentForCard.firstName[0]}
                  </div>

                  <div className="space-y-1">
                    <h4 className="font-bold text-white text-sm leading-tight">
                      {selectedStudentForCard.fullName}
                    </h4>
                    <div className="text-[11px] font-mono text-stitch-gold font-bold">
                      {selectedStudentForCard.studentCode}
                    </div>
                    <div className="text-[10px] text-slate-300">
                      {selectedStudentForCard.stream}
                    </div>
                  </div>
                </div>

                {/* Card Metadata Grid */}
                <div className="grid grid-cols-2 gap-2 text-[10px] pt-3 border-t border-white/15">
                  <div>
                    <span className="text-slate-400 block">Card Serial:</span>
                    <span className="font-mono font-semibold text-white">
                      {selectedStudentForCard.digitalIdCardSerial || 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Valid Thru:</span>
                    <span className="font-semibold text-white">August 2027</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Campus:</span>
                    <span className="font-semibold text-white truncate block">{selectedStudentForCard.campus}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Registrar Stamp:</span>
                    <span className="font-semibold text-stitch-gold">Verified</span>
                  </div>
                </div>

                {/* QR Seal & Security Verification */}
                <div className="pt-2 flex items-center justify-between border-t border-white/10">
                  <div className="space-y-0.5">
                    <div className="text-[8px] text-slate-400 font-mono uppercase">Cryptographic Token</div>
                    <div className="text-[9px] text-stitch-gold font-mono truncate max-w-[170px]">
                      {selectedStudentForCard.digitalIdQrHash?.slice(0, 20)}...
                    </div>
                  </div>
                  <div className="p-1 bg-white rounded-lg shrink-0">
                    <QrCode className="w-9 h-9 text-slate-900" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 text-slate-400 text-xs">
                Select a student to preview their digital card
              </div>
            )}
          </Card>
        </div>

        {/* Right: Students ID Card Management Table (2 Cols) */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-6 bg-white border-stitch-border shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search student or card serial..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-stitch-primary focus:outline-none"
                />
              </div>

              <div className="text-xs text-slate-500 font-medium">
                {students.filter((s) => s.digitalIdIssued).length} of {students.length} Cards Minted
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-3">Student</th>
                    <th className="py-2.5 px-3">Grade</th>
                    <th className="py-2.5 px-3">Card Serial</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((std) => (
                    <tr
                      key={std.id}
                      onClick={() => setSelectedStudentForCard(std)}
                      className={`cursor-pointer transition-colors ${
                        selectedStudentForCard?.id === std.id ? 'bg-emerald-50/60' : 'hover:bg-slate-50/50'
                      }`}
                    >
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{std.fullName}</div>
                        <div className="text-[10px] font-mono text-stitch-primary">{std.studentCode}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        {std.grade} ({std.section})
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600">
                        {std.digitalIdCardSerial || (
                          <span className="text-slate-400 italic">Not minted</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {std.digitalIdIssued ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Active
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            Unissued
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {!std.digitalIdIssued ? (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleGenerateId(std.studentCode);
                            }}
                            className="bg-stitch-primary hover:bg-stitch-primary-800 text-white text-[10px] font-bold px-2.5 py-1 rounded"
                          >
                            Mint ID
                          </Button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedStudentForCard(std);
                            }}
                            className="text-stitch-gold-700 font-bold hover:underline text-[11px]"
                          >
                            Preview
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
