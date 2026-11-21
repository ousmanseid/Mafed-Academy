'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Bot,
  User,
  ShieldCheck,
  TrendingUp,
  Building,
  Award,
  HelpCircle,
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
    text: 'Good day, Dr. Girma Haile Mekonnen. I am Keleme, grounded institutional intelligence advisor for the School Director office (ACT-03). I have verified access to MAFED academic policies, Federal MoE directives, faculty tenure rosters, and institutional finance metrics. How may I support executive decision-making today?',
    timestamp: 'Just now',
  },
];

const SUGGESTED_QUERIES = [
  'Audit MoE assessment policy compliance (40/20/40 rule)',
  'Analyze Bole vs Saris campus gender parity indices',
  'Review faculty tenure distribution & sabbatical eligibility',
  'Summarize Cambridge IGCSE STEM pathway transition milestones',
];

export default function DirectorKelemePage() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const handleSend = (textToSend?: string) => {
    const query = textToSend || inputText;
    if (!query.trim()) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: 'Just now',
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputText('');
    setIsThinking(true);

    setTimeout(() => {
      let reply = '';
      const lower = query.toLowerCase();

      if (lower.includes('moe') || lower.includes('40/20/40') || lower.includes('assessment')) {
        reply =
          '**Institutional Assessment Directive Verification (MOD-09 / MoE 2026/A-4):**\n\nAll secondary curricula currently maintain the mandated 40% Continuous Assessment, 20% Midterm Assessment, and 40% Final Examination formula across Grade 9-12 classrooms. No unauthorized modifications detected. Examination lockdowns are ready for enforcement upon your executive decree.';
      } else if (lower.includes('parity') || lower.includes('campus') || lower.includes('gender')) {
        reply =
          '**Campus Equity & Gender Parity Telemetry:**\n\nConsolidated enrollment stands at 1,240 scholars (840 Bole Bulbula HQ, 400 Saris Campus). Gender distribution is 642 Male (51.8%) and 598 Female (48.2%), representing a balanced Parity Index of 0.93. Both campuses fully exceed the Federal Ministry of Education National Equity standard.';
      } else if (lower.includes('faculty') || lower.includes('tenure') || lower.includes('sabbatical')) {
        reply =
          '**Faculty Governance & Sabbatical Review:**\n\nThere are 78 appointed instructional faculty members across 4 academic directorates. Institutional retention is 94% with an average tenure of 6.2 years. Current pending sabbatical petition APL-2026-003 for Senior Lecturer Kidanemariam Tesfaye satisfies all institutional criteria under BR-022, with certified substitute coverage allocated.';
      } else {
        reply =
          '**Executive Intelligence Synthesis:**\n\nI have evaluated institutional records across both campuses. The current academic term operates at 94.2% student attendance and 98.4% faculty attendance. Financial collection progress has reached 92.8% of the annual target (14.84M ETB). No unresolved security or severe non-compliance tickets are active.';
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
            Institutional AI Advisory · MOD-14 / ACT-03
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Keleme Strategic Advisory Console
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Grounded intelligence assistant for high-level institutional analysis, policy alignment, and compliance verification.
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

      {/* Interactive Chat Window */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl shadow-sm flex flex-col h-[520px] overflow-hidden">
        {/* Chat Stream */}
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
              Keleme is referencing institutional registers and MoE directives...
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-3">
          <Input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Inquire regarding institutional policy, academic benchmarks, or campus metrics..."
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
