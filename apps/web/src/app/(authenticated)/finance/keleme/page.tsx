'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { ArrowLeft } from 'lucide-react';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const PRESET_QUERIES = [
  'Which fee tariffs are waiting for Director approval?',
  'Summarize school fee collections, outstanding arrears & pending refunds',
  'What does owner policy say about new-applicant registration fees?',
  'Draft a clear payment reminder notice for guardians',
];

export default function KelemeFinanceAdvisorPage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-6 max-w-5xl mx-auto p-4 md:p-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link aria-label="Back to Finance" href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Keleme
            </h1>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {PRESET_QUERIES.map((q, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void chat.sendMessage(q)}
            className="text-xs px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#0B1843] text-slate-700 transition-colors text-left cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      <KelemeWorkspaceChat
        chat={chat}
        emptyTitle="Ask about tariffs, collections or messages"
        emptySubtitle=""
        placeholder="Ask about tariffs, payments, arrears or refunds..."
      />
    </div>
  );
}
