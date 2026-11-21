'use client';

import React, { useState } from 'react';
import {
  MessageSquare,
  ShieldAlert,
  Building,
  CheckCircle2,
  Clock,
  Send,
  FileCheck,
  Search,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface StrategicInquiry {
  id: string;
  refCode: string;
  source: 'Ministry of Education' | 'Addis Ababa Education Bureau' | 'Parent Teacher Association' | 'Cambridge Assessment';
  subject: string;
  dateReceived: string;
  status: 'Under Review' | 'Cleared & Responded' | 'Action Mandated';
  summary: string;
  responseDraft?: string;
}

const INITIAL_REQUESTS: StrategicInquiry[] = [
  {
    id: 'req-01',
    refCode: 'MOE-AUD-2026-08',
    source: 'Ministry of Education',
    subject: 'Triennial Institutional Quality Assurance & Laboratory Safety Inspection',
    dateReceived: '2026-11-18',
    status: 'Cleared & Responded',
    summary:
      'Submission of updated chemical inventory safety certifications and Cambridge secondary accreditation records for Bole Campus science laboratories.',
    responseDraft:
      'Submitted complete laboratory audit binder, MoE chemical licensing, and fire suppression compliance report on Nov 20.',
  },
  {
    id: 'req-02',
    refCode: 'AAEB-CUR-2026-14',
    source: 'Addis Ababa Education Bureau',
    subject: 'Grade 8 & Grade 12 National Examination Registration Validation',
    dateReceived: '2026-11-15',
    status: 'Action Mandated',
    summary:
      'Verification of 165 Grade 8 and 140 Grade 12 candidate national database biometric and scholastic ID alignment.',
    responseDraft:
      'Registrar Office (ACT-04) instructed to complete biometric sync before the December 5 institutional deadline.',
  },
  {
    id: 'req-03',
    refCode: 'PTA-EXEC-2026-03',
    source: 'Parent Teacher Association',
    subject: 'Executive Petition: Saris Campus Transport Bus Route Expansion',
    dateReceived: '2026-11-10',
    status: 'Under Review',
    summary:
      'Request for two additional shuttle transit loops serving Kality and Akaki catchment zones for Saris Campus elementary scholars.',
  },
];

export default function DirectorRequestsPage() {
  const [requests, setRequests] = useState<StrategicInquiry[]>(INITIAL_REQUESTS);
  const [selectedRequest, setSelectedRequest] = useState<StrategicInquiry | null>(null);
  const [responseText, setResponseText] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleResolve = (reqId: string) => {
    if (!responseText.trim()) return;

    setRequests((prev) =>
      prev.map((r) =>
        r.id === reqId
          ? {
              ...r,
              status: 'Cleared & Responded',
              responseDraft: responseText,
            }
          : r
      )
    );

    setSuccessMsg('Executive response and compliance clearance officially logged.');
    setSelectedRequest(null);
    setResponseText('');
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            External Governance & Inquiries · FR-021
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Strategic Inquiries & Regulatory Dockets
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Institutional petitions, Ministry of Education inspections, and stakeholder governance communications.
          </p>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Response Drawer / Modal */}
      {selectedRequest && (
        <Card className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <span className="font-mono text-xs font-bold text-[#0C3B2E]">
                {selectedRequest.refCode}
              </span>
              <h2 className="text-base font-serif font-black text-slate-900 mt-0.5">
                Executive Response: {selectedRequest.subject}
              </h2>
            </div>
            <button
              onClick={() => setSelectedRequest(null)}
              className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer font-bold"
            >
              Close
            </button>
          </div>

          <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
            <strong>Inquiry Summary:</strong> {selectedRequest.summary}
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Official Executive Directives / Formal Response
            </label>
            <textarea
              value={responseText}
              onChange={(e) => setResponseText(e.target.value)}
              rows={4}
              placeholder="Record institutional clearance, delegated instructions, or formal dispatch..."
              className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-hidden"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedRequest(null)}
              className="rounded-xl text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleResolve(selectedRequest.id)}
              className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Send className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>Record Director Resolution</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Requests List */}
      <div className="space-y-4">
        {requests.map((req) => (
          <Card
            key={req.id}
            className="p-6 bg-white border border-slate-200/80 rounded-3xl shadow-xs space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                    {req.refCode}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      req.status === 'Cleared & Responded'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : req.status === 'Action Mandated'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
                <h3 className="text-base font-serif font-bold text-slate-900 mt-2">
                  {req.subject}
                </h3>
                <span className="text-xs text-slate-500 block">
                  Origin: <strong>{req.source}</strong> · Received: {req.dateReceived}
                </span>
              </div>

              {req.status !== 'Cleared & Responded' && (
                <Button
                  onClick={() => {
                    setSelectedRequest(req);
                    setResponseText(req.responseDraft || '');
                  }}
                  className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 py-1.5 text-xs font-bold cursor-pointer shrink-0"
                >
                  Action & Clear
                </Button>
              )}
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 p-4 rounded-2xl border border-slate-100">
              {req.summary}
            </p>

            {req.responseDraft && (
              <div className="p-3 bg-emerald-50/70 border border-emerald-100 rounded-xl text-xs text-emerald-950 flex items-start gap-2">
                <FileCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-emerald-900 block">Logged Executive Directive:</span>
                  <p className="mt-0.5">{req.responseDraft}</p>
                </div>
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
