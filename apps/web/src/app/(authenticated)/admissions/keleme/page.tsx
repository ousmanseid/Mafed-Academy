'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  User,
  ShieldCheck,
  Building,
  GraduationCap,
  Award,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'm1',
    sender: 'keleme',
    text: 'Greetings, Officer Biruk Worku Tesfaye. I am Keleme, grounded admissions policy intelligence assistant for the Admissions Directorate (ACT-05). I can assist you with MoE age eligibility cutoffs, transfer document authenticity rules, Cambridge IGCSE prerequisites, and campaign seat capacity auditing. How may I support the intake process today?',
    timestamp: 'Just now',
  },
];

const SUGGESTED_QUERIES = [
  'Verify Grade 9 age eligibility cutoff under MoE directives',
  'Review required documents for Grade 11 STEM transfer applicants',
  'Audit current campaign seat capacity utilization (250 seats)',
  'Explain rule BR-031 regarding advisory OCR document verification',
];

export default function AdmissionsKelemePage() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const handleSend = (queryText?: string) => {
    const query = queryText || inputText;
    if (!query.trim()) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: 'Just now',
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!queryText) setInputText('');
    setIsThinking(true);

    setTimeout(() => {
      let reply = '';
      const lower = query.toLowerCase();

      if (lower.includes('age') || lower.includes('cutoff') || lower.includes('eligibility')) {
        reply =
          '**MoE Age Eligibility Guidelines (Directive 2026/ED-02):**\n\n• **Grade 9 Intake:** Minimum age is 14 years old as of European September 1. Candidates under 13.5 require exceptional scholastic waiver from the Addis Ababa Education Bureau.\n• **Primary Foundation (Grade 1):** Minimum age is 6 completed years.\n• Birth certificates must be authenticated via the Federal Vital Events Agency.';
      } else if (lower.includes('transfer') || lower.includes('stem') || lower.includes('grade 11')) {
        reply =
          '**Grade 11 STEM Transfer Prerequisites (WF-02 & BR-010):**\n\n1. Certified Grade 10 National Examination transcript with minimum 3.00 GPA in Natural Sciences.\n2. Official school leaving and conduct clearance certificate from prior accredited school.\n3. Valid Addis Ababa Education Bureau transfer verification serial (MOE-TR).\n4. Minimum score of 60% on the MAFED STEM entrance placement exam.';
      } else if (lower.includes('capacity') || lower.includes('seat') || lower.includes('utilization')) {
        reply =
          '**Campaign Seat Capacity Analysis (CMP-2026-FALL):**\n\n• Approved Seat Ceiling: 250 Seats (Approved by Dr. Girma Haile Mekonnen per C-23).\n• Total Applications Received: 184 Dossiers.\n• Formal Offers Extended: 65 Offers.\n• Capacity Realization: 73.6% of campaign target. Sufficient seats remain for Grade 9 foundation cohorts, but Grade 11 STEM seats are currently near saturation (IC-10 enforced).';
      } else if (lower.includes('br-031') || lower.includes('ocr') || lower.includes('advisory')) {
        reply =
          '**Statutory Rule BR-031 (Advisory Checks):**\n\nAutomated OCR scanning (INT-07) and rule-based anomaly detection (INT-08) generate *advisory flags only*. An automated match does not constitute official verification; you must manually inspect the physical or digital document before toggling the status to `Verified`.';
      } else {
        reply =
          '**Admissions Directorate Synthesis:**\n\nI have evaluated the intake queue. 42 dossiers are currently in `ReadyForDecision` status awaiting outcome determinations. Transfer records for Cathedral and Sandford applicants have been cross-referenced with national databases. All admissions activities remain within statutory pre-enrollment bounds.';
      }

      const botMsg: ChatMessage = {
        id: `msg-resp-${Date.now()}`,
        sender: 'keleme',
        text: reply,
        timestamp: 'Just now',
      };

      setMessages((prev) => [...prev, botMsg]);
      setIsThinking(false);
    }, 700);
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Intake Policy AI · MOD-14 / ACT-05
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Keleme Admissions Policy Advisor
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Grounded intelligence on MoE matriculation rules, transfer clearance prerequisites, and campaign seat auditing.
          </p>
        </div>
      </div>

      {/* Suggested Quick Prompts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SUGGESTED_QUERIES.map((promptText, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(promptText)}
            className="text-left p-3.5 rounded-2xl bg-white border border-slate-200/80 hover:border-[#0C3B2E] text-xs font-semibold text-slate-700 transition-all hover:shadow-xs flex items-center justify-between group cursor-pointer"
          >
            <span>{promptText}</span>
            <Sparkles className="w-4 h-4 text-[#D99B26] group-hover:scale-110 transition-transform shrink-0 ml-2" />
          </button>
        ))}
      </div>

      {/* Chat Console */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl shadow-sm flex flex-col h-[520px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 max-w-2xl ${
                m.sender === 'user' ? 'ml-auto flex-row-reverse' : ''
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  m.sender === 'user'
                    ? 'bg-[#0C3B2E] text-white'
                    : 'bg-[#D99B26] text-slate-900 font-bold'
                }`}
              >
                {m.sender === 'user' ? (
                  <User className="w-4 h-4" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
              </div>

              <div
                className={`p-4 rounded-2xl text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'bg-[#0C3B2E] text-white rounded-tr-none'
                    : 'bg-slate-50 border border-slate-100 text-slate-800 rounded-tl-none whitespace-pre-line'
                }`}
              >
                {m.text}
                <span
                  className={`block text-[9px] mt-1.5 ${
                    m.sender === 'user' ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {m.timestamp}
                </span>
              </div>
            </div>
          ))}

          {isThinking && (
            <div className="flex items-center gap-2 text-xs text-slate-400 italic pl-11">
              <Sparkles className="w-3.5 h-3.5 animate-spin text-[#D99B26]" />
              Keleme is referencing MoE matriculation directives and admissions registers...
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-3">
          <Input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Inquire regarding MoE eligibility, transfer guidelines, or campaign capacity..."
            className="bg-white rounded-xl text-xs"
          />
          <Button
            onClick={() => handleSend()}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5 text-[#D99B26]" />
            <span>Consult</span>
          </Button>
        </div>
      </Card>
    </div>
  );
}
