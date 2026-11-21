'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Bot,
  User,
  ShieldAlert,
  Clock,
  BookOpen,
  CheckCircle,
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
    text: 'Selam Bethlehem! I am Keleme, your AI Pastoral & Grade 11 Behavioral Advisor. I can assist you with restorative justice hearing frameworks, chronic absenteeism triage under BR-010, at-risk GPA interventions, and drafting parent conference compacts. How may I support the Grade 11 cohort today?',
    timestamp: '09:00 AM',
    suggestions: [
      'Draft Level 2 parent conference summons script for Blen Tesfaye',
      'Analyze Grade 11-C chronic attendance anomalies (BR-010)',
      'Prepare restorative counseling questions for lab safety violation',
      'Generate academic recovery checklist for GPA < 2.0 students',
    ],
  },
];

export default function KelemePastoralAdvisorPage() {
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
        'Under MAFED Academy Pastoral Protocols (MOD-09, WF-08, BR-016), restorative intervention begins with establishing accountability while preserving student dignity. I have formulated an evidence-backed pastoral action framework aligned with Ethiopian secondary education standards.';

      if (text.toLowerCase().includes('parent') || text.toLowerCase().includes('conference')) {
        replyText =
          '**Parent Conference Framework (MOD-11):**\n1. State objective observations first (dates, incidents, attendance metrics) without accusatory language.\n2. Inquire into home environment and external stressors.\n3. Present the 3-step restorative compact: structured study/reflection, daily sign-off by guardian, and bi-weekly counselor check-ins.\n4. Both guardian and student must sign the MAFED Pastoral Conduct Pledge.';
      } else if (text.toLowerCase().includes('attendance') || text.toLowerCase().includes('br-010')) {
        replyText =
          '**BR-010 Chronic Absenteeism Protocol:**\nStudents with absence rates >15% (e.g. 9+ unexcused days in Grade 11-C) must receive an immediate formal summons. Under BR-010, failure to resolve unexcused absences within 5 business days triggers an automatic academic probation flag and loss of semester examination eligibility.';
      } else if (text.toLowerCase().includes('safety') || text.toLowerCase().includes('lab')) {
        replyText =
          '**Laboratory Safety & Disciplinary Review (MOD-09 Level 3):**\nUnexcused lab presence and safety non-compliance constitutes an immediate hazard to students and faculty. Head of Grade authority includes conducting the initial inquiry and recommending up to 3 days suspension. Escalation must be transmitted to School Director (ACT-03) for formal suspension execution under BR-016.';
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
          <span>MOD-14 · Keleme AI Pastoral & Behavioral Advisor</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Keleme Pastoral Intelligence & Counseling Assistant
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Permission-aware AI guidance for student counseling, disciplinary hearings, and restorative dialogue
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
                      Recommended Pastoral Actions:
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
              <span>Keleme is formulating pastoral recommendations...</span>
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
            placeholder="Ask Keleme about pastoral counseling, BR-010 attendance, or conference scripts..."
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
