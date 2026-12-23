'use client';

import React, { useState } from 'react';
import {
  Award,
  CheckCircle,
  Printer,
  ShieldCheck,
  HelpCircle,
  Lock,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { PreliminaryResultsPanel } from '@/components/academics/preliminary-results-panel';

export default function ParentResultsPage() {
  const {
    activeWard,
    isAcademicAccessAllowed,
    createParentRequest,
  } = useParentStore();


  const [inquiryModalOpen, setInquiryModalOpen] = useState(false);
  const [inquiryNotes, setInquiryNotes] = useState('');
  const [inquirySuccess, setInquirySuccess] = useState<string | null>(null);
  const [submittingInquiry, setSubmittingInquiry] = useState(false);

  if (!isAcademicAccessAllowed) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        <Card className="p-8 bg-amber-50/60 border-2 border-dashed border-amber-300 rounded-2xl text-center space-y-3">
          <Lock className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900 font-heading">
            Academic Performance Records Restricted (IC-04)
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            Under MAFED institutional data access policy IC-04, published numerical report cards are protected until guardianship documents for{' '}
            <strong>{activeWard.fullName || 'this student'}</strong> are verified by the Registrar Office.
          </p>
        </Card>
      </div>
    );
  }

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryNotes.trim() || submittingInquiry) return;
    setSubmittingInquiry(true);
    try {
      const ticketNo = await createParentRequest(
        activeWard.studentCode,
        'Academic Inquiry',
        'MEDIUM',
        `Academic Review Inquiry for ${activeWard.fullName}`,
        inquiryNotes.trim(),
      );
      setInquirySuccess(ticketNo);
      setTimeout(() => {
        setInquirySuccess(null);
        setInquiryModalOpen(false);
        setInquiryNotes('');
      }, 1500);
    } finally {
      setSubmittingInquiry(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Award className="w-4 h-4 text-stitch-gold" />
            <span>Certified Numerical Academic Transcripts</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Numerical Results for {activeWard.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeWard.grade} · {activeWard.section} · Permanent ID: <span className="font-mono font-bold text-[#0B1843]">{activeWard.studentCode}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={() => setInquiryModalOpen(true)} variant="outline" className="text-xs font-bold">
            <HelpCircle className="w-4 h-4 mr-1" /> Inquire About Marks
          </Button>
          <Button onClick={() => window.print()} className="bg-stitch-primary text-white text-xs font-bold">
            <Printer className="w-4 h-4 mr-1.5" /> Print Report Card
          </Button>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="MAFED Numerical Grading Standard: Guardian Portal displays Test, Assignment and Final Examination (out of 60) marks, course totals, the semester average and one overall semester rank within the grade (no letter grades or course ranks)."
      />

      {activeWard.studentId && (
        <Card className="p-6 bg-white border-stitch-border space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Preliminary marks (not yet official)</h2>
          <PreliminaryResultsPanel key={`prelim-${activeWard.studentId}`} studentId={activeWard.studentId} canComplain={false} />
        </Card>
      )}

      <Card className="p-6 bg-white border-stitch-border">
        {activeWard.studentId ? (
          <StudentAcademicRecordsPanel key={activeWard.studentId} studentId={activeWard.studentId} />
        ) : (
          <p className="text-xs text-slate-500">Select a linked child to view academic records.</p>
        )}
      </Card>

      {inquiryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Inquire About Marks — {activeWard.fullName}</h3>
              <button onClick={() => setInquiryModalOpen(false)} className="text-slate-400 font-bold">✕</button>
            </div>
            {inquirySuccess ? (
              <div className="py-6 text-center text-emerald-700 font-bold">Inquiry Submitted ({inquirySuccess})!</div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4 mt-4">
                <textarea
                  rows={4}
                  required
                  value={inquiryNotes}
                  onChange={(e) => setInquiryNotes(e.target.value)}
                  placeholder="Enter your marks inquiry for the Registrar & Subject Department..."
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setInquiryModalOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={submittingInquiry} className="bg-stitch-primary text-white font-bold">
                    {submittingInquiry ? 'Submitting...' : 'Submit Inquiry'}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
