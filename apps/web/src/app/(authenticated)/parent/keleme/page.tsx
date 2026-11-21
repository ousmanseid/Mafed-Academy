'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  BookOpen,
  Calendar,
  CreditCard,
  UserCheck,
  Bot,
  User,
  Lightbulb,
  ShieldCheck,
  HelpCircle,
  GraduationCap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
}

const PRESET_PARENT_QUESTIONS = [
  'How do I schedule an official conference with Kaleb’s teachers?',
  'What are the tuition payment deadlines and verified CBE / Telebirr accounts?',
  'What is the MoE 85% attendance rule for semester exam clearance?',
  'How does the dual-certified academic grading system work?',
  'What support does MAFED offer for Grade 12 National University Entrance Exams?',
  'How do I submit an excused medical absence note for my ward?',
];

const KNOWLEDGE_RESPONSES: Record<string, string> = {
  conference: `**Parent-Teacher Consultation Booking Protocol:**
• MAFED Academy conducts scheduled faculty consultations on alternate Friday afternoons (3:30 PM – 5:30 PM EAT).
• To request an individual meeting with your ward’s homeroom supervisor (Rahel Desta) or subject specialists, navigate to the **Requests & Inquiries** portal or click "Book Faculty Conference".
• Consultation requests are acknowledged within 24 hours by the Registrar Office, and an official invitation badge will be issued for campus entry at Bole Bulbula Campus Security Gate 1.`,

  tuition: `**MAFED Tuition Schedule & Settlement Accounts:**
• **Monthly Due Date:** Tuition installments are due on or before the 10th day of each academic month.
• **Official Bank Accounts:**
  - Commercial Bank of Ethiopia (CBE): \`1000234567891\` (MAFED Academy General Fund)
  - Bank of Abyssinia: \`88219412\`
  - Awash Bank: \`0132049182300\`
  - Telebirr Merchant ID: \`*127*4492#\`
• **Slip Verification Rule:** When you submit a deposit slip via your Tuition & Fees portal, it is queued for Bursar verification. Your account balance updates automatically upon Bursar stamp approval.`,

  attendance: `**MoE 85% Attendance & Exam Clearance Regulation (FR-011):**
• Under Ethiopian Ministry of Education directives and MAFED Institutional Statutes, every student must maintain an attendance record of at least 85% across all scheduled periods.
• Students falling below 85% are automatically flagged by the registrar and will be barred from sitting for Semester Final Examinations.
• If your child misses school due to illness or family emergency, please submit an official doctor’s certificate through the **Ward Attendance** portal within 5 working days so it is recorded as an "Excused Absence".`,

  grading: `**MAFED Dual-Certified Academic Assessment Framework (MOD-09, IC-05):**
• Coursework evaluation is structured as follows:
  - Continuous Assessment & Practical Labs: 20%
  - Mid-Term Examination: 30%
  - Semester Final Examination: 50%
• Final Term Report Cards undergo rigorous dual-certification:
  1. Department Head & Subject Teacher verification
  2. Registrar & School Director institutional seal
• Once certified, report cards are permanently archived in the immutable transcript registry and released to verified parents.`,

  university: `**Grade 12 STEM & University Entrance Preparation:**
• For senior secondary scholars like Kaleb, MAFED Academy provides:
  - Weekly intensive remedial problem-solving sessions in Advanced Mathematics and Physics.
  - Mock Ethiopian University Entrance Examination (EUEE) drills conducted every Saturday morning.
  - Cambridge International AS/A Level preparation pathways for scholars aiming for overseas university scholarships.
  - Dedicated university application counseling headed by the Academic Director.`,

  absence: `**Submitting an Excused Absence Explanation:**
1. Navigate to the **Ward Attendance** tab in your parent portal.
2. Select your child and locate the flagged absent date in the session log.
3. Click **"Submit Absence Explanation"**, enter the medical or compassionate reason, and attach a doctor's slip or clinic note.
4. The Homeroom Supervisor and Registrar Meseret Berhanu will review the submission within 48 hours to grant an "Excused Absence" status.`,
};

export default function ParentKelemePage() {
  const { profile, activeWard, wards, selectChild } = useParentStore();

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      sender: 'keleme',
      text: `Selam ${profile.fullName}! I am Keleme, your AI Family Academic & Policy Advisor at MAFED Academy. I am here to assist you with policies, fee schedules, exam regulations, and academic progress for your children: ${wards.map((w) => `${w.firstName} (${w.grade})`).join(', ')}. How can I assist you today?`,
      timestamp: 'Just now',
    },
  ]);

  const [inputQuery, setInputQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const handleSend = (text: string) => {
    if (!text.trim()) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setIsTyping(true);

    setTimeout(() => {
      const lower = text.toLowerCase();
      let reply = `Thank you for your inquiry regarding "${text}". For personalized assistance or urgent administrative matters concerning ${activeWard.fullName}, you can open an official ticket in the **Requests & Inquiries** console or contact the Bole Bulbula Campus front desk directly at +251 11 663 2121.`;

      if (lower.includes('conference') || lower.includes('meet') || lower.includes('teacher') || lower.includes('appointment')) {
        reply = KNOWLEDGE_RESPONSES.conference!;
      } else if (lower.includes('tuition') || lower.includes('fee') || lower.includes('bank') || lower.includes('cbe') || lower.includes('telebirr') || lower.includes('pay')) {
        reply = KNOWLEDGE_RESPONSES.tuition!;
      } else if (lower.includes('attendance') || lower.includes('85') || lower.includes('threshold') || lower.includes('exam clearance') || lower.includes('moe')) {
        reply = KNOWLEDGE_RESPONSES.attendance!;
      } else if (lower.includes('grade') || lower.includes('gpa') || lower.includes('dual') || lower.includes('mark') || lower.includes('report card') || lower.includes('assessment')) {
        reply = KNOWLEDGE_RESPONSES.grading!;
      } else if (lower.includes('university') || lower.includes('entrance') || lower.includes('euee') || lower.includes('stem') || lower.includes('grade 12')) {
        reply = KNOWLEDGE_RESPONSES.university!;
      } else if (lower.includes('absence') || lower.includes('absent') || lower.includes('doctor') || lower.includes('medical') || lower.includes('excuse')) {
        reply = KNOWLEDGE_RESPONSES.absence!;
      }

      const kelemeMsg: ChatMessage = {
        id: `k-${Date.now()}`,
        sender: 'keleme',
        text: reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, kelemeMsg]);
      setIsTyping(false);
    }, 700);
  };

  return (
    <div className="space-y-6">
      {/* Boundary of Authority Banner */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Keleme AI Family Academic & Policy Advisor (Parent Knowledge Companion)"
      />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-emerald-950/40 p-6 rounded-2xl border border-emerald-800/40 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold mb-1">
            <Sparkles className="w-4 h-4" />
            <span>AI Family Guidance & Institutional Knowledge</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Keleme Family Academic Advisor</h1>
          <p className="text-emerald-300/80 text-sm mt-1">
            Instant clarification on school policies, grading frameworks, exam regulations, and fee deadlines.
          </p>
        </div>

        {/* Multi-Child Selector */}
        <div className="flex items-center gap-2 bg-emerald-900/60 p-2 rounded-xl border border-emerald-700/50">
          <GraduationCap className="w-5 h-5 text-emerald-400 ml-1" />
          <div className="text-xs text-emerald-200">
            <span className="text-emerald-400 font-semibold">Active Ward Focus:</span>
            <select
              value={activeWard.studentCode}
              onChange={(e) => selectChild(e.target.value)}
              className="ml-2 bg-emerald-950 text-white font-medium text-xs px-2.5 py-1 rounded-lg border border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-400"
            >
              {wards.map((w) => (
                <option key={w.studentCode} value={w.studentCode}>
                  {w.fullName} ({w.grade})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chat Area (2 Columns) */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl flex flex-col h-[600px]">
            {/* Message Stream */}
            <div className="flex-1 overflow-y-auto space-y-4 pr-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-bold shadow-md ${
                      msg.sender === 'user'
                        ? 'bg-amber-600 text-white'
                        : 'bg-emerald-600 text-white border border-emerald-400'
                    }`}
                  >
                    {msg.sender === 'user' ? <User className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
                  </div>

                  <div
                    className={`max-w-[85%] rounded-2xl p-4 shadow-sm text-sm ${
                      msg.sender === 'user'
                        ? 'bg-amber-600/90 text-white rounded-tr-none'
                        : 'bg-emerald-900/60 border border-emerald-700/50 text-emerald-50 rounded-tl-none'
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                    <div
                      className={`text-[10px] mt-2 font-mono ${
                        msg.sender === 'user' ? 'text-amber-200' : 'text-emerald-400/80'
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>
                </div>
              ))}

              {isTyping && (
                <div className="flex items-center gap-3 text-emerald-400 text-sm italic">
                  <div className="w-8 h-8 rounded-full bg-emerald-600/60 flex items-center justify-center">
                    <Bot className="w-4 h-4 animate-pulse text-white" />
                  </div>
                  <span>Keleme is formulating response with official MAFED statutes...</span>
                </div>
              )}
            </div>

            {/* Input Controls */}
            <div className="pt-4 border-t border-emerald-800/40 mt-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend(inputQuery);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  placeholder={`Ask Keleme about policies, ${activeWard.firstName}'s curriculum, or fee deadlines...`}
                  className="flex-1 bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-4 py-3 text-sm text-white placeholder-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <Button
                  type="submit"
                  disabled={!inputQuery.trim() || isTyping}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-3 rounded-xl flex items-center gap-2 font-semibold shadow-md"
                >
                  <Send className="w-4 h-4" />
                  <span>Ask</span>
                </Button>
              </form>
            </div>
          </Card>
        </div>

        {/* Sidebar: Recommended Prompts & Quick Reference */}
        <div className="space-y-6">
          {/* Quick Questions */}
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm mb-3">
              <Lightbulb className="w-4 h-4 text-amber-400" />
              <span>Recommended Topics</span>
            </h3>
            <div className="space-y-2">
              {PRESET_PARENT_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(q)}
                  className="w-full text-left p-3 rounded-xl bg-emerald-900/40 hover:bg-emerald-900/80 border border-emerald-800/50 hover:border-emerald-600 text-xs text-emerald-200 transition-all leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
          </Card>

          {/* Institutional Compliance Card */}
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl space-y-3">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Authoritative Knowledge Base</span>
            </h3>
            <p className="text-xs text-emerald-300/80 leading-relaxed">
              Keleme is grounded in the authoritative MAFED School Documentation Package, Ministry of Education (MoE) Circulars, and Academic Handbook.
            </p>
            <div className="pt-2 border-t border-emerald-800/40 space-y-1.5 text-xs text-emerald-300">
              <div className="flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                <span>MoE 85% Exam Clearance Rule</span>
              </div>
              <div className="flex items-center gap-2">
                <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                <span>10-Month Tuition Schedule</span>
              </div>
              <div className="flex items-center gap-2">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Dual-Certified Report Cards (MOD-09)</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
