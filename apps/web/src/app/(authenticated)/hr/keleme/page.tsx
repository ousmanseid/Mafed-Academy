'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const SUGGESTED_QUERIES = [
  'Which accepted contracts are ready for HR teacher onboarding?',
  'Summarize active vacancies & pending leave requests',
  'Does teacher account creation need a second Director approval?',
  'Draft an interview invitation email for a shortlisted Physics teacher',
];

export default function HrKelemePage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Keleme Human Resources Policy Advisor
          </h1>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SUGGESTED_QUERIES.map((promptText, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void chat.sendMessage(promptText)}
            className="text-left p-3.5 rounded-2xl bg-white border border-slate-200/80 hover:border-[#0B1843] text-xs font-semibold text-slate-700 transition-all hover:shadow-xs flex items-center justify-between group cursor-pointer"
          >
            <span>{promptText}</span>
            <Sparkles className="w-4 h-4 text-[#DFB478] group-hover:scale-110 transition-transform shrink-0 ml-2" />
          </button>
        ))}
      </div>

      <KelemeWorkspaceChat
        chat={chat}
        emptyTitle="Ask Keleme"
        placeholder="Ask a question..."
      />
    </div>
  );
}
