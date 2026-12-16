'use client';

import React from 'react';
import { Sparkles, Lightbulb } from 'lucide-react';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const PRESET_QUESTIONS = [
  'What is my semester rank and published results?',
  'Compare my previous semester results',
  'How much school fee do I owe?',
  'Explain JavaScript async/await with examples',
  'Write an email to my teacher about an assignment',
];

const INITIAL_MESSAGES = [
  {
    id: 'm1',
    sender: 'keleme' as const,
    text: `Hello! I'm Keleme, your AI Academic Advisor & Study Companion at Mafed Academy. I can help you check your own enrollment, published results, fees, and school policies — and I can also help you study, solve math, write emails, or learn programming.`,
    timestamp: 'Just now',
  },
];

export default function StudentKelemePage() {
  const chat = useKelemeChat({
    persistentConversations: true,
    initialMessages: INITIAL_MESSAGES,
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4 text-stitch-gold" />
            <span>AI Academic Advisor &amp; Learning Companion</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Keleme AI Student Companion
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Get help with studying, coding, math, writing, Mafed Academy policies, or your own student records
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Keleme Student Companion answers general study questions and shows only your own authorized school records."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {PRESET_QUESTIONS.map((q, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void chat.sendMessage(q)}
            className="p-3 bg-white border border-stitch-border rounded-xl text-left hover:border-stitch-primary hover:bg-stitch-surface/50 transition-all text-xs text-slate-700 font-medium flex items-start gap-2 shadow-2xs cursor-pointer"
          >
            <Lightbulb className="w-4 h-4 text-stitch-gold-700 shrink-0 mt-0.5" />
            <span className="line-clamp-2">{q}</span>
          </button>
        ))}
      </div>

      <KelemeWorkspaceChat
        chat={chat}
        emptyTitle="Ask Keleme anything"
        emptySubtitle="Ask about your results, attendance, fees, exam preparation, writing, math, or programming."
        placeholder="Ask Keleme about study topics, coding, math, writing, or your Mafed student portal..."
      />
    </div>
  );
}
