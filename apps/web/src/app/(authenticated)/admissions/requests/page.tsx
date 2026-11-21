'use client';

import React, { useState } from 'react';
import {
  MessageSquare,
  Send,
  CheckCircle2,
  Clock,
  User,
  Phone,
  Mail,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface ApplicantInquiry {
  id: string;
  ticketNumber: string;
  senderName: string;
  senderEmail: string;
  senderPhone: string;
  subject: string;
  receivedAt: string;
  status: 'Open' | 'Responded';
  message: string;
  officerResponse?: string;
}

const INITIAL_INQUIRIES: ApplicantInquiry[] = [
  {
    id: 'inq-01',
    ticketNumber: 'INQ-2026-081',
    senderName: 'Yohannes Mekonnen',
    senderEmail: 'yohannes.m@gmail.com',
    senderPhone: '+251 91 123 4567',
    subject: 'Transportation Route Availability for Saris Campus Grade 9 Scholar',
    receivedAt: 'Today, 09:15 AM',
    status: 'Open',
    message:
      'We received our offer for Abel. Could admissions confirm if the morning school bus route picks up at Bole Bulbula Ring Road?',
  },
  {
    id: 'inq-02',
    ticketNumber: 'INQ-2026-078',
    senderName: 'Fikru Kassaye',
    senderEmail: 'fikru.k@outlook.com',
    senderPhone: '+251 91 345 6789',
    subject: 'Resubmission of Sandford Grade 9 Conduct Certificate',
    receivedAt: 'Yesterday, 03:00 PM',
    status: 'Responded',
    message:
      'I have obtained the embossed conduct certificate from Sandford administration. Should I upload it or hand-deliver it to the admissions office?',
    officerResponse:
      'You may upload the scan directly through your applicant dashboard or submit a physical certified copy to the Bole HQ admissions counter.',
  },
];

export default function AdmissionsRequestsPage() {
  const [inquiries, setInquiries] = useState<ApplicantInquiry[]>(INITIAL_INQUIRIES);
  const [activeInquiry, setActiveInquiry] = useState<ApplicantInquiry | null>(null);
  const [replyText, setReplyText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSendReply = (inqId: string) => {
    if (!replyText.trim()) return;

    setInquiries((prev) =>
      prev.map((inq) =>
        inq.id === inqId
          ? {
              ...inq,
              status: 'Responded',
              officerResponse: replyText,
            }
          : inq
      )
    );

    setFeedback(`Formal reply sent to applicant via SMS and email.`);
    setActiveInquiry(null);
    setReplyText('');
    setTimeout(() => setFeedback(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Applicant Communications · COM-01
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Applicant Inquiries & Guardian Communications
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Omnichannel admissions inquiries, guidance requests, and prospective parent support communications.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Reply Modal */}
      {activeInquiry && (
        <Card className="p-6 bg-white border border-slate-200 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-slate-900">
              Reply to Inquiry: {activeInquiry.ticketNumber} ({activeInquiry.senderName})
            </h3>
            <button
              onClick={() => setActiveInquiry(null)}
              className="text-xs text-slate-400 hover:text-slate-600 font-bold"
            >
              Cancel
            </button>
          </div>

          <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
            <strong>Guardian Message:</strong> {activeInquiry.message}
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Official Admissions Response
            </label>
            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              rows={4}
              placeholder="Provide clear institutional instructions and next steps..."
              className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-hidden"
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setActiveInquiry(null)}
              className="text-xs rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleSendReply(activeInquiry.id)}
              className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold rounded-xl flex items-center gap-2"
            >
              <Send className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>Dispatch Response</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Inquiries List */}
      <div className="space-y-4">
        {inquiries.map((inq) => (
          <Card
            key={inq.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#0C3B2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    {inq.ticketNumber}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      inq.status === 'Responded'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {inq.status}
                  </span>
                </div>
                <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                  {inq.subject}
                </h3>
                <span className="text-xs text-slate-500 block">
                  Guardian: <strong>{inq.senderName}</strong> · Phone: {inq.senderPhone} · Email: {inq.senderEmail}
                </span>
              </div>

              {inq.status === 'Open' && (
                <Button
                  onClick={() => {
                    setActiveInquiry(inq);
                    setReplyText('');
                  }}
                  className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-1.5 text-xs font-bold shrink-0"
                >
                  Reply
                </Button>
              )}
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100">
              {inq.message}
            </p>

            {inq.officerResponse && (
              <div className="p-3 bg-emerald-50/70 border border-emerald-100 rounded-xl text-xs text-emerald-950">
                <span className="font-bold text-emerald-900 block">Logged Admissions Response:</span>
                <p className="mt-0.5">{inq.officerResponse}</p>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
