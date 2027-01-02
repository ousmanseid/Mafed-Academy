'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import { Lightbulb } from 'lucide-react';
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
    text: `Hello! I'm Keleme. Ask me about your results, attendance, fees or your studies.`,
    timestamp: 'Just now',
  },
];

export default function StudentKelemePage() {
  const tr = useT();
  const chat = useKelemeChat({
    persistentConversations: true,
    initialMessages: INITIAL_MESSAGES,
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            {tr('Keleme')}
          </h1>
        </div>
      </div>


      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {PRESET_QUESTIONS.map((q, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void chat.sendMessage(q)}
            className="p-3 bg-white border border-stitch-border rounded-xl text-left hover:border-stitch-primary hover:bg-stitch-surface/50 transition-all text-xs text-slate-700 font-medium flex items-start gap-2 shadow-2xs cursor-pointer"
          >
            <Lightbulb className="w-4 h-4 text-stitch-gold-700 shrink-0 mt-0.5" />
            <span className="line-clamp-2">{tr(q)}</span>
          </button>
        ))}
      </div>

      <KelemeWorkspaceChat
        chat={chat}
        emptyTitle={tr('Ask Keleme anything')}
        emptySubtitle={tr('Ask about your results, attendance, fees, exam preparation, writing, math, or programming.')}
        placeholder={tr('Ask Keleme...')}
      />
    </div>
  );
}
