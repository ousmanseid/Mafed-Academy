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
  HelpCircle,
  Award,
  Layers,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useTeacherStore } from '@/lib/use-teacher-store';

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
    text: 'Greetings, Hanna. I am Keleme AI, your pedagogical co-pilot. I can assist you with lesson plan scaffolding aligned with the Ethiopian MOE secondary mathematics syllabus, quiz problem generation, rubric design, or assessment moderation requirements under BR-004 and BR-005. How may I support your classroom today?',
    timestamp: 'Just now',
  },
];

const PRESET_QUERIES = [
  'Generate 3 practice problems on quadratic inequalities with real-world Ethiopian engineering contexts.',
  'What are the mandatory rules for mark batch submission and Department Head moderation (BR-005)?',
  'How does the 15-minute attendance submission window work under BR-010?',
  'Draft a 45-minute lesson plan outline for Grade 11 Differential Calculus (Rates of Change).',
];

export default function KelemeTeacherAdvisorPage() {
  const { profile } = useTeacherStore();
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

      if (lower.includes('br-005') || lower.includes('moderation') || lower.includes('department head')) {
        reply =
          'Under business rule BR-005 and workflow WF-06, subject teachers record continuous assessment raw scores (20% Assignments, 30% Midterm, 50% Final Exam). Once submitted, the mark batch is sealed from teacher edits and routed directly to the Department Head (Samuel Wolde) for statistical distribution checks and moderation approval.';
      } else if (lower.includes('br-010') || lower.includes('attendance') || lower.includes('15')) {
        reply =
          'Under business rule BR-010 and module MOD-05, teachers must record period attendance within the first 15 minutes of scheduled class time. Marking any student as ABSENT automatically triggers a real-time notification to their registered parent/guardian in the Parent Portal (ACT-12).';
      } else if (lower.includes('calculus') || lower.includes('rate of change') || lower.includes('lesson plan')) {
        reply =
          'Here is a scaffolding plan for Grade 11 Calculus (45 min):\n1. Hook (5 min): Grand Ethiopian Renaissance Dam (GERD) spillway water discharge velocity v(t) = s\'(t).\n2. Direct Instruction (15 min): Deriving f\'(x) from first principles and power rule.\n3. Guided Practice (15 min): Calculating instantaneous velocity and tangent slopes.\n4. Exit Ticket (10 min): Compute rate of change of spherical reservoir volume.';
      } else if (lower.includes('quadratic') || lower.includes('problems') || lower.includes('engineering')) {
        reply =
          'Here are 3 contextual problems:\n1. Parabolic Arch: The suspension bridge in Blue Nile Gorge follows y = -0.02x^2 + 1.2x. Find maximum clearance altitude.\n2. Crop Yield Optimization: Farm cooperative profit P(x) = -5x^2 + 200x - 500 ETB. Determine optimal hectarage.\n3. Projectile Ballistics: Projectile altitude h(t) = -4.9t^2 + 39.2t. Find flight time until ground impact.';
      } else {
        reply =
          'Under MAFED instructional policy, classroom instruction must emphasize both rigorous mathematical derivation and active student engagement. You can submit continuous assessment marks for Grade 10-A, 10-B, or 11-STEM via your Classroom Gradebook, or assign homework tasks in the Assignments console.';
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
            <Link href="/teacher" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Keleme AI Pedagogical Assistant
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              <Sparkles className="w-3 h-3 mr-1 text-purple-600" />
              MOD-14 Faculty AI
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Secondary curriculum alignment, lesson plan generator, and assessment moderation intelligence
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

      {/* Chat Container */}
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
                  H
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-400 italic">
              <Bot className="w-4 h-4 text-purple-500 animate-spin" />
              <span>Keleme is assembling pedagogical recommendations...</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-slate-200 flex items-center gap-2">
          <input
            type="text"
            placeholder="Ask Keleme for lesson outlines, contextual word problems, or grading rubrics..."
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
