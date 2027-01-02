'use client';

import { useT } from '@/lib/i18n';
import { sectionLabel } from '@/lib/display-text';
import React, { useState } from 'react';
import {
  Printer,
  HelpCircle,
  Lock,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useParentStore } from '@/lib/use-parent-store';
import { StudentAcademicRecordsPanel } from '@/components/academics/academic-record-views';
import { SchoolStamp } from '@/components/signatures/school-stamp';

export default function ParentResultsPage() {
  const tr = useT();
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
            {tr('Results locked')}
          </h2>
          <p className="text-xs text-amber-800 max-w-lg mx-auto">
            {tr('Visible after the Registrar verifies your link to')}{' '}
            <strong>{activeWard.fullName || tr('this student')}</strong>.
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
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <p className="hidden text-sm font-bold text-slate-900 print:block">{tr('Mafed Academy')}</p>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('Results · {0}', [activeWard.fullName])}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr('{0} · {1} · Student ID:', [activeWard.grade, tr(sectionLabel(activeWard.section))])}{' '}<span className="font-mono font-bold text-[#0B1843]">{activeWard.studentCode}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={() => setInquiryModalOpen(true)} variant="outline" className="text-xs font-bold">
            <HelpCircle className="w-4 h-4 mr-1" />{' '}{tr('Inquire About Marks')}
          </Button>
          <Button onClick={() => window.print()} className="max-sm:self-start max-sm:border max-sm:border-slate-300 max-sm:bg-white max-sm:text-stitch-primary max-sm:hover:bg-slate-50 bg-stitch-primary text-white text-xs font-bold">
            <Printer className="w-4 h-4 mr-1.5" />{' '}{tr('Print Report Card')}
          </Button>
        </div>
      </div>


      <Card className="p-6 max-sm:p-0 max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none bg-white border-stitch-border">
        {activeWard.studentId ? (
          <StudentAcademicRecordsPanel key={activeWard.studentId} studentId={activeWard.studentId} />
        ) : (
          <p className="text-xs text-slate-500">{tr('Select a linked child to view academic records.')}</p>
        )}
        <SchoolStamp />
      </Card>

      {inquiryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4" data-dialog role="dialog" aria-modal="true" aria-label={tr('Inquire About Marks')}>
          <Card className="max-w-lg w-full bg-white p-6 rounded-2xl shadow-2xl border border-stitch-border text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">{tr('Inquire About Marks — {0}', [activeWard.fullName])}</h3>
              <button onClick={() => setInquiryModalOpen(false)} className="text-slate-500 font-bold">✕</button>
            </div>
            {inquirySuccess ? (
              <div className="py-6 text-center text-emerald-700 font-bold">{tr('Inquiry Submitted ({0})!', [inquirySuccess])}</div>
            ) : (
              <form onSubmit={handleInquirySubmit} className="space-y-4 mt-4">
                <textarea
                  rows={4}
                  required
                  value={inquiryNotes}
                  onChange={(e) => setInquiryNotes(e.target.value)}
                  placeholder={tr('Your question about these marks...')}
                  className="w-full p-2.5 border border-slate-300 rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setInquiryModalOpen(false)}>{tr('Cancel')}</Button>
                  <Button type="submit" disabled={submittingInquiry} className="bg-stitch-primary text-white font-bold">
                    {submittingInquiry ? tr('Submitting...') : tr('Submit Inquiry')}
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
