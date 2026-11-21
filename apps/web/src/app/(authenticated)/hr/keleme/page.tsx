'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  User,
  Briefcase,
  ShieldCheck,
  Calendar,
  Building,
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
    text: 'Greetings, Officer Selamawit Desta Legesse. I am Keleme, grounded institutional HR & labor intelligence advisor for the Human Resources Directorate (ACT-06). I have access to the Ethiopian Labor Proclamation (Proclamation No. 1156/2019), Ministry of Education teacher licensing directives, faculty tenure schedules, and institutional leave entitlement guidelines. How may I support personnel operations today?',
    timestamp: 'Just now',
  },
];

const SUGGESTED_QUERIES = [
  'Verify statutory annual leave entitlements under Labor Proclamation 1156/2019',
  'Review teacher probation period and contract termination guidelines',
  'Audit current faculty retention rate and headcount distribution (78 staff)',
  'Explain rule BR-021 regarding Director hiring sign-off requirements',
];

export default function HrKelemePage() {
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

      if (lower.includes('leave') || lower.includes('proclamation') || lower.includes('annual')) {
        reply =
          '**Ethiopian Labor Proclamation No. 1156/2019 (Annual Leave Provisions):**\n\n• Article 77: A worker is entitled to 16 working days of uninterrupted annual leave for the first year of service.\n• Article 77(2): An additional one working day of annual leave is added for every additional two years of service.\n• Sick leave (Article 85) allows up to 6 months of medical leave with graduated wage support upon certification by an accredited medical board.';
      } else if (lower.includes('probation') || lower.includes('termination') || lower.includes('contract')) {
        reply =
          '**Probation & Contract Regulation (Articles 11 & 27):**\n\n• Probationary employment period cannot exceed 60 consecutive working days.\n• Notice of termination for non-disciplinary severance requires a minimum 30 days written notice.\n• For educational institutions, contracts should be harmonized with the academic calendar terms.';
      } else if (lower.includes('retention') || lower.includes('headcount') || lower.includes('78')) {
        reply =
          '**Institutional Faculty Telemetry Analysis:**\n\n• Total Employed Staff: 78 Personnel (66 Full-Time, 12 Specialist Contract).\n• Retention Rate: 94.2% across Bole and Saris campuses (well above the private school average of 88.5%).\n• Active monthly payroll commitments: ~2.45M ETB fully reconciled with ERCA statutory tax withholdings.';
      } else if (lower.includes('br-021') || lower.includes('director') || lower.includes('hiring')) {
        reply =
          '**Institutional Rule BR-021 (Hiring Authorization):**\n\nWhile HR manages vacancy posting, shortlisting, and panel interviews (WF-05), only the School Director (ACT-03) has the legal authority to approve hiring decisions (UC-40) and commission Department Heads or Heads of Grade (WF-13, IC-11). Attempting to onboard a candidate without Director approval violates governance constraints.';
      } else {
        reply =
          '**Human Resources Directorate Synthesis:**\n\nI have evaluated staff dockets. Two leave requests are pending approval, both with verified substitute allocations. Candidate Yared Tadesse is currently queued for Director review for the Senior Physics vacancy. All employee Kebele registrations are up to date.';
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
            Labor Regulations AI · MOD-14 / ACT-06
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Keleme Human Resources Policy Advisor
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Grounded intelligence on Ethiopian labor proclamations, statutory leave entitlements, and hiring governance.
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
              Keleme is referencing Ethiopian labor proclamations and HR registers...
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-3">
          <Input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Inquire regarding Labor Proclamation 1156/2019, contract rules, or leave..."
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
