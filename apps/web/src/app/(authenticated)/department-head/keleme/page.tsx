'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Send,
  Bot,
  User,
  ArrowLeft,
  BookOpen,
  Award,
  Layers,
  CheckCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useDeptHeadStore } from '@/lib/use-depthead-store';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'k-1',
    sender: 'keleme',
    text: 'Greetings, Department Head Samuel. I am Keleme AI, your academic leadership and curricular moderation co-pilot. I can assist you with statistical outlier detection in Continuous Assessment marks, Ethiopian MOE syllabus pacing reviews, or lesson plan evaluation rubrics. How may I assist your department today?',
    timestamp: 'Just now',
  },
];

const PRESET_QUERIES = [
  'What are the mandatory validation checks for certifying a mark batch under BR-005?',
  'Explain the 20/30/50 Continuous Assessment weighting framework mandated by MOE standards.',
  'How do I handle a bimodal score distribution detected in Grade 11 Chemistry?',
  'What criteria should I use to evaluate weekly lesson plan submissions under MOD-06?',
];

export default function KelemeDeptHeadAdvisorPage() {
  const { profile } = useDeptHeadStore();
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [inputQuery, setInputQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSend = (text: string) => {
    if (!text.trim()) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setLoading(true);

    setTimeout(() => {
      let reply = '';
      const lower = text.toLowerCase();

      if (lower.includes('br-005') || lower.includes('moderation') || lower.includes('certifying')) {
        reply =
          'Under business rule BR-005 and workflow WF-06, Department Heads must verify:\n1. 100% adherence to the 20/30/50 weighting split.\n2. Normal statistical distribution (Gaussian curve without anomalous clusterings).\n3. Zero missing student scores on the official enrolled roster.\nOnce certified as VERIFIED, the batch is sealed and routed to Head of Grade (ACT-10) and Registrar (ACT-04).';
      } else if (lower.includes('20/30/50') || lower.includes('weighting') || lower.includes('continuous assessment')) {
        reply =
          'Under Ethiopian MOE secondary framework guidelines:\n- Formative Continuous Assessment (Assignments, Quizzes, Classwork): 20%\n- Midterm Summative Examination: 30%\n- Final Cumulative Examination: 50%\nTotal marks must equal 100%. Any batch deviating from this distribution must be returned for teacher revision.';
      } else if (lower.includes('bimodal') || lower.includes('chemistry') || lower.includes('distribution')) {
        reply =
          'A bimodal distribution indicates that students separated into high-mastery and low-mastery groups. Recommended steps:\n1. Run item difficulty analysis on question-level response data.\n2. Inquire whether lab apparatus availability affected Section A.\n3. Recommend that instructor Kidanemariam offer targeted remedial workshops before final marks are sealed.';
      } else if (lower.includes('lesson plan') || lower.includes('mod-06') || lower.includes('criteria')) {
        reply =
          'Under module MOD-06, evaluate lesson plans against:\n1. Explicit alignment with Ethiopian MOE standard codes.\n2. Clear 3-part pedagogical arc: Hook/Diagnostic (10 min), Core Guided Practice (25 min), Exit Ticket (10 min).\n3. Contextualization to Ethiopian science & engineering challenges.\n4. Laboratory safety and waste protocols.';
      } else {
        reply =
          'Under MAFED academic governance, the Department Head possesses full authority over STEM curriculum pacing, marks moderation, and instructional mentorship across Mathematics, Physics, Chemistry, and Biology.';
      }

      const kelemeMsg: ChatMessage = {
        id: `k-${Date.now()}`,
        sender: 'keleme',
        text: reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, kelemeMsg]);
      setLoading(false);
    }, 800);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/department-head" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Keleme AI Curricular & Moderation Copilot
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              <Sparkles className="w-3 h-3 mr-1 text-purple-600" />
              MOD-14 Academic AI
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Departmental curriculum analytics, statistical outlier inspection, and pedagogical guidance
          </p>
        </div>
      </div>

      {/* Preset Buttons */}
      <div className="flex flex-wrap gap-2">
        {PRESET_QUERIES.map((q, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(q)}
            className="text-xs px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-stitch-gold text-slate-700 transition-colors text-left"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Box */}
      <Card className="h-[480px] flex flex-col border-slate-200 bg-white">
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 text-xs leading-relaxed ${
                m.sender === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {m.sender === 'keleme' && (
                <div className="w-8 h-8 rounded-full bg-purple-100 border border-purple-200 flex items-center justify-center shrink-0 text-purple-700">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[80%] p-3.5 rounded-xl whitespace-pre-line ${
                  m.sender === 'user'
                    ? 'bg-stitch-primary text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                <div>{m.text}</div>
                <div
                  className={`text-[9px] mt-1.5 ${
                    m.sender === 'user' ? 'text-stitch-primary-200 text-right' : 'text-slate-400'
                  }`}
                >
                  {m.timestamp}
                </div>
              </div>

              {m.sender === 'user' && (
                <div className="w-8 h-8 rounded-full bg-stitch-gold/20 border border-stitch-gold/40 flex items-center justify-center shrink-0 text-slate-900 font-bold">
                  S
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-400 italic">
              <Bot className="w-4 h-4 text-purple-500 animate-spin" />
              <span>Keleme is analyzing curricular guidelines...</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-slate-200 flex items-center gap-2">
          <input
            type="text"
            placeholder="Ask Keleme regarding mark moderation, syllabus standards, or statistical variance..."
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend(inputQuery)}
            className="flex-1 text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary"
          />
          <button
            onClick={() => handleSend(inputQuery)}
            disabled={!inputQuery.trim() || loading}
            className="p-2.5 bg-stitch-gold text-slate-950 rounded-lg hover:bg-[#c98d20] disabled:opacity-50 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </Card>
    </div>
  );
}
