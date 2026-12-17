'use client';

import React, { useState } from 'react';
import {
  Clock,
  Calendar,
  MapPin,
  ShieldCheck,
  AlertTriangle,
  Printer,
  FileCheck,
  CheckCircle,
  HelpCircle,
  User,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

export default function StudentExaminationsPage() {
  const { examinations, profile } = useStudentStore();
  const [activeTab, setActiveTab] = useState<'SCHEDULE' | 'RULES'>('SCHEDULE');

  const handlePrintSlip = () => {
    window.print();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Clock className="w-4 h-4 text-stitch-gold" />
            <span>Official Examination Timetable & Seating · FR-014</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Examination Schedule
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {[profile.academicYear, profile.grade && `Grade ${profile.grade}`, profile.section && `Section ${profile.section}`, profile.stream && `Stream: ${profile.stream}`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={handlePrintSlip}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 shadow-xs"
          >
            <Printer className="w-4 h-4 mr-1.5" />
            Print Exam Hall Slip
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Official Examination Board Rules: Hall entry closes strictly 15 minutes before exam commencement. All candidates must display their physical MAFED Student ID Card on the assigned desk."
      />

      {/* Tabs */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setActiveTab('SCHEDULE')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === 'SCHEDULE'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          Examination Timetable & Seating ({examinations.length} Papers)
        </button>
        <button
          onClick={() => setActiveTab('RULES')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            activeTab === 'RULES'
              ? 'bg-stitch-primary text-white shadow-xs'
              : 'bg-white text-slate-700 hover:bg-slate-50 border border-stitch-border'
          }`}
        >
          Institutional Code of Conduct & Aids
        </button>
      </div>

      {activeTab === 'SCHEDULE' ? (
        <div className="space-y-4">
          {/* Exam Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {examinations.map((exam) => (
              <Card
                key={exam.id}
                className="p-6 bg-white border-stitch-border hover:border-stitch-primary/40 transition-all shadow-2xs space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold font-mono text-stitch-primary bg-stitch-surface border border-stitch-border px-2.5 py-0.5 rounded-lg">
                      {exam.subjectCode}
                    </span>
                    <h3 className="text-lg font-bold text-slate-900 mt-2">{exam.subjectName}</h3>
                    <p className="text-xs text-slate-500 font-semibold">{exam.paperTitle}</p>
                  </div>
                  <span className="text-xs font-bold font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    {exam.maxMarks} Marks
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                      Date & Time
                    </span>
                    <span className="font-semibold text-slate-900 mt-0.5 block">{exam.date || 'To be announced'}</span>
                    {exam.time ? <span className="text-[11px] font-mono text-slate-600 block">{exam.time}</span> : null}
                  </div>

                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                      Hall & Seat Allocation
                    </span>
                    <span className="font-bold text-stitch-primary mt-0.5 block">{exam.hall || 'Not yet assigned'}</span>
                    {exam.seatNumber ? (
                      <span className="text-[11px] font-mono font-bold text-slate-800 block">
                        Assigned Seat #{exam.seatNumber}
                      </span>
                    ) : null}
                  </div>
                </div>

                {(exam.invigilator || (exam.allowedAids && exam.allowedAids.length > 0)) && (
                  <div className="text-xs space-y-1 pt-1 border-t border-slate-100">
                    {exam.invigilator ? (
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span>Chief Invigilator: {exam.invigilator}</span>
                      </div>
                    ) : null}
                    {exam.allowedAids && exam.allowedAids.length > 0 ? (
                      <div className="flex items-start gap-1.5 text-slate-600">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>Allowed Aids: {exam.allowedAids.join(', ')}</span>
                      </div>
                    ) : null}
                  </div>
                )}
              </Card>
            ))}
          </div>

          {/* Hall Admission Slip Preview Container */}
          <Card className="p-6 bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-stitch-primary" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Official Exam Admission Ticket</h3>
                  <p className="text-xs text-slate-500">Candidate details from your enrollment record</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 text-xs">
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Candidate</span>
                <span className="font-bold text-slate-900">{profile.fullName}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Permanent ID</span>
                <span className="font-mono font-bold text-slate-900">{profile.studentIdNumber}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Class & Stream</span>
                <span className="font-bold text-slate-900">
                  {[profile.grade, profile.section].filter(Boolean).join('-')}
                  {profile.stream ? ` · ${profile.stream}` : ''}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Campus Center</span>
                <span className="font-bold text-slate-900">{profile.campus}</span>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        /* Examination Rules & Conduct */
        <div className="space-y-4">
          <Card className="p-6 bg-white border-stitch-border space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-stitch-gold-700" />
              Institutional Examination Code of Conduct
            </h3>

            <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-start gap-2.5">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-slate-900">Punctuality:</strong> Candidates must report outside the examination hall at least 20 minutes before the scheduled start time. Doors will close 5 minutes prior to paper distribution.
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-start gap-2.5">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-slate-900">Identification:</strong> The physical MAFED Student ID card must remain clearly visible on the upper-right corner of the candidate desk throughout the examination session.
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-start gap-2.5">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-slate-900">Permitted Materials:</strong> Blue/black pens, HB pencils, erasers, non-programmable scientific calculators (Casio fx-991EX or equivalent for STEM exams only). Formula sheets will be provided inside the paper booklet.
                </div>
              </div>

              <div className="p-3 bg-red-50 rounded-xl border border-red-200 flex items-start gap-2.5 text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-red-950">Strictly Prohibited:</strong> Mobile phones, smartwatches, programmable calculators, unauthorized notes, correction fluid, and verbal/non-verbal communication during the session. Violation results in automatic zero score and disciplinary board review.
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
