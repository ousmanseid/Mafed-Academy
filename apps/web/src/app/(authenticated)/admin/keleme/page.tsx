'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Building,
  Calendar,
  Clock,
  Layers,
  User,
} from 'lucide-react';
import { Card } from '@/components/ui/card';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
  suggestions?: string[];
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-01',
    sender: 'keleme',
    text: 'Selam Almaz! I am Keleme, your AI Operational & Master Timetabling Copilot. I can assist you with optimizing the 32-section weekly bell schedule, room allocation conflict checks, drafting broadcast notices (MOD-13), and validating 2017 E.C. Ethiopian educational calendar milestones. How may I assist school operations today?',
    timestamp: '09:00 AM',
    suggestions: [
      'Check for room allocation conflicts between STEM Labs and ICT Centers',
      'Draft emergency weather broadcast notice for school community',
      'Optimize Section 11-A vs 11-B chemistry lab rotation slots',
      'Verify 2017 E.C. Semester I examination window compliance',
    ],
  },
];

export default function KelemeOperationsCopilotPage() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const handleSendMessage = (textToSend?: string) => {
    const text = textToSend || input;
    if (!text.trim()) return;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    setTimeout(() => {
      let replyText =
        'Under MAFED Operational Protocols (MOD-01, MOD-04, MOD-10), school operations are harmonized with Ministry standards and campus facility allocations.';

      if (text.toLowerCase().includes('conflict') || text.toLowerCase().includes('room') || text.toLowerCase().includes('lab')) {
        replyText =
          '**Master Timetable Parity Audit (MOD-04):**\n1. All 42 operational venues across secondary blocks currently exhibit 0 time overlaps.\n2. Lab STEM-01 (Chemistry) has double-period allocations reserved on Tuesday mornings (11-A) and Thursday afternoons (11-B).\n3. Turing ICT Center has 1 open slot on Wednesday Period 4 for ad-hoc coding workshops.';
      } else if (text.toLowerCase().includes('broadcast') || text.toLowerCase().includes('emergency') || text.toLowerCase().includes('notice')) {
        replyText =
          '**Draft Multi-Channel Broadcast Notice (MOD-13):**\n*Headline:* Scheduled Campus Logistics & Safety Announcement\n*Target Audience:* ALL (Students, Parents, Faculty)\n*Message Body:* "Please be advised that all afternoon extracurricular sessions and library study halls will conclude at 16:30 today to facilitate scheduled campus facility inspections. Regular instructional schedules resume tomorrow at 08:30."';
      } else if (text.toLowerCase().includes('calendar') || text.toLowerCase().includes('exam') || text.toLowerCase().includes('2017')) {
        replyText =
          '**2017 E.C. Academic Calendar Verification:**\nSemester I regular sessions encompass 18 instructional weeks (Meskerem 5 to Tir 22). The official midterm assessment block is scheduled for Week 9, followed by the comprehensive examination window from Tir 7 to Tir 18 (Jan 15–26, 2026). All dates align with MOE directive guidelines.';
      }

      const kelemeMsg: ChatMessage = {
        id: `kel-${Date.now()}`,
        sender: 'keleme',
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, kelemeMsg]);
      setIsTyping(false);
    }, 900);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Sparkles className="w-4 h-4" />
          <span>MOD-14 · Keleme AI Operations & Scheduling Copilot</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Keleme Operational Intelligence & Timetable Advisor
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Permission-aware AI copilot for campus space optimization, bell schedules, and broadcast notices
        </p>
      </div>

      {/* Chat Window */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col h-[560px]">
        {/* Messages scroll area */}
        <div className="flex-1 overflow-y-auto space-y-4 p-2 text-xs">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.sender === 'keleme' && (
                <div className="w-8 h-8 rounded-full bg-stitch-primary text-[#D99B26] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-xl rounded-2xl p-4 leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-stitch-primary text-white rounded-tr-none'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-none'
                }`}
              >
                <div className="whitespace-pre-line">{msg.text}</div>
                <div
                  className={`mt-2 text-[10px] ${
                    msg.sender === 'user' ? 'text-stitch-primary-200' : 'text-slate-400'
                  }`}
                >
                  {msg.timestamp}
                </div>

                {msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-200 space-y-1.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Recommended Operational Actions:
                    </span>
                    {msg.suggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => handleSendMessage(sug)}
                        className="block w-full text-left p-1.5 rounded-lg bg-white border border-slate-200 hover:border-stitch-gold text-[11px] text-slate-700 hover:text-stitch-primary transition-colors"
                      >
                        → {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {msg.sender === 'user' && (
                <div className="w-8 h-8 rounded-full bg-stitch-gold-600 text-white flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {isTyping && (
            <div className="flex gap-3 items-center text-slate-400 text-xs italic">
              <Sparkles className="w-4 h-4 text-stitch-gold animate-spin" />
              <span>Keleme is analyzing facility allocations and timetable matrices...</span>
            </div>
          )}
        </div>

        {/* Input box */}
        <div className="pt-3 border-t border-slate-100 flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            placeholder="Ask Keleme about room conflicts, bell schedule rules, or broadcast drafts..."
            className="flex-1 px-4 py-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
          <button
            type="button"
            onClick={() => handleSendMessage()}
            className="px-4 py-2.5 bg-stitch-primary text-white rounded-xl hover:bg-stitch-primary-600 font-bold flex items-center gap-1.5 text-xs shadow-sm"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Consult</span>
          </button>
        </div>
      </Card>
    </div>
  );
}
