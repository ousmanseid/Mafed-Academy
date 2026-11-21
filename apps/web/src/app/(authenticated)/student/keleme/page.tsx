'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  BookOpen,
  HelpCircle,
  Award,
  Clock,
  UserCheck,
  Bot,
  User,
  Lightbulb,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useStudentStore } from '@/lib/use-student-store';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
}

const PRESET_QUESTIONS = [
  'How is my Semester I GPA calculated at MAFED?',
  'What is the attendance threshold for final exam eligibility?',
  'What is the policy for late assignment submissions?',
  'Give me study techniques for Grade 11 STEM Physics and Chemistry.',
];

const KNOWLEDGE_RESPONSES: Record<string, string> = {
  gpa: `At MAFED Academy, your Semester GPA is calculated using the standard credit-weighted continuous assessment system:
• Assignment & Continuous Lab Work: 20%
• Midterm Examination: 30%
• Semester Final Examination: 50%
Total: 100% per subject.
Letter grades correspond to points: A+ (90-100%, 4.0), A (85-89%, 4.0), B+ (80-84%, 3.5), B (75-79%, 3.0), C (60-74%, 2.0), F (<60%, 0.0). Your current cumulative GPA is 3.82 (High Honors).`,

  attendance: `According to Ethiopian Ministry of Education regulations and MAFED School Policy (FR-011):
• You must maintain a minimum of 85% attendance across all scheduled sessions to be legally eligible to sit for the Semester Final Examinations.
• If you are absent due to illness, submit an official doctor certificate through the Student Attendance Portal within 5 working days for the absence to be categorized as "Excused".`,

  late: `Under departmental coursework regulations:
• Assignments submitted within 24 hours after the deadline receive a standard 10% late penalty deduction.
• Deliverables submitted between 24 and 48 hours late are penalized by 25%.
• Submissions after 48 hours require prior approval and an official exemption ticket from the Academic Department Head.`,

  study: `For Grade 11 Natural Science STEM scholars:
1. Daily Problem Practice: Dedicate at least 45 minutes daily to solving Advanced Mathematics and Physics numerical problems.
2. Conceptual Laboratory Review: Review your Chemistry and Biology experimental procedures and formula derivations before every practical session in Science Lab 2.
3. Active Recall & Spaced Repetition: Summarize core principles every weekend rather than cramming before midterms.`,
};

export default function StudentKelemePage() {
  const { profile } = useStudentStore();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      sender: 'keleme',
      text: `Hello ${profile.firstName}! I am Keleme, your AI Academic Advisor & Learning Companion at MAFED Academy. How can I assist you today with your Grade 11 STEM coursework, school policies, or study planning?`,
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
      let reply = `Thank you for asking about "${text}". As a MAFED Secondary Scholar, remember to verify deadlines in your Assignments portal and consult your homeroom teacher, Rahel Desta, for personal academic accommodations.`;

      if (lower.includes('gpa') || lower.includes('calculate') || lower.includes('grade')) {
        reply = KNOWLEDGE_RESPONSES.gpa!;
      } else if (lower.includes('attendance') || lower.includes('absent') || lower.includes('threshold') || lower.includes('eligib')) {
        reply = KNOWLEDGE_RESPONSES.attendance!;
      } else if (lower.includes('late') || lower.includes('deadline') || lower.includes('penalty')) {
        reply = KNOWLEDGE_RESPONSES.late!;
      } else if (lower.includes('study') || lower.includes('technique') || lower.includes('physics') || lower.includes('chemistry')) {
        reply = KNOWLEDGE_RESPONSES.study!;
      }

      const botMsg: ChatMessage = {
        id: `k-${Date.now()}`,
        sender: 'keleme',
        text: reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, botMsg]);
      setIsTyping(false);
    }, 1000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4 text-stitch-gold" />
            <span>Institutional AI Academic Advisor & Student Learning Assistant</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Keleme AI Student Companion
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Grounded in MAFED institutional policies, Ethiopian MoE curriculum guidelines, and STEM coursework rules
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Keleme Student Academic Advisor: Keleme is an AI companion designed for curriculum assistance and policy guidance. For formal administrative decisions, submit an official service ticket to the Registrar."
      />

      {/* Preset Question Suggestions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {PRESET_QUESTIONS.map((q, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(q)}
            className="p-3.5 bg-white border border-stitch-border rounded-xl text-left hover:border-stitch-primary hover:bg-stitch-surface/50 transition-all text-xs text-slate-700 font-medium flex items-start gap-2 shadow-2xs"
          >
            <Lightbulb className="w-4 h-4 text-stitch-gold-700 shrink-0 mt-0.5" />
            <span className="line-clamp-2">{q}</span>
          </button>
        ))}
      </div>

      {/* Interactive Chat Window */}
      <Card className="p-6 bg-white border-stitch-border space-y-4 min-h-[480px] flex flex-col justify-between">
        {/* Messages Container */}
        <div className="space-y-4 overflow-y-auto max-h-[500px] pr-2">
          {messages.map((m) => {
            const isKeleme = m.sender === 'keleme';
            return (
              <div
                key={m.id}
                className={`flex items-start gap-3 ${
                  isKeleme ? '' : 'flex-row-reverse'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                    isKeleme
                      ? 'bg-gradient-to-br from-stitch-primary to-stitch-primary-800 text-stitch-gold shadow-inner'
                      : 'bg-slate-800 text-white'
                  }`}
                >
                  {isKeleme ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
                </div>

                <div
                  className={`max-w-2xl p-4 rounded-2xl text-xs leading-relaxed ${
                    isKeleme
                      ? 'bg-slate-50 border border-slate-200 text-slate-800'
                      : 'bg-stitch-primary text-white shadow-xs'
                  }`}
                >
                  <p className="whitespace-pre-line">{m.text}</p>
                  <span
                    className={`text-[9px] font-mono mt-1.5 block ${
                      isKeleme ? 'text-slate-400' : 'text-white/60'
                    }`}
                  >
                    {m.timestamp}
                  </span>
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className="flex items-center gap-2 text-xs text-slate-400 italic">
              <Sparkles className="w-3.5 h-3.5 text-stitch-gold animate-spin" />
              <span>Keleme is formulating response...</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(inputQuery);
          }}
          className="pt-4 border-t border-slate-100 flex items-center gap-2"
        >
          <input
            type="text"
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            placeholder="Ask Keleme about exam formulas, attendance rules, assignment deadlines, or study strategies..."
            className="flex-1 text-xs p-3 rounded-xl border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
          />
          <Button
            type="submit"
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 px-4 py-3 h-auto"
          >
            <Send className="w-4 h-4 mr-1" />
            Ask Keleme
          </Button>
        </form>
      </Card>
    </div>
  );
}
