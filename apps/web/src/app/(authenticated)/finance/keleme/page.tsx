'use client';

import React from 'react';
import Link from 'next/link';
import { Sparkles, ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Keleme Finance &amp; Bursar Advisor
            </h1>
            <Badge variant="neutral" className="bg-[#F2F4FA] text-[#0B1843] border-[#D4DCF0] text-xs">
              <Sparkles className="w-3 h-3 mr-1 text-[#DFB478]" />
              Finance Assistant
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Live fee ledger analysis, tariff policies, financial calculations, and communication drafting
          </p>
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
        emptyTitle="Ask Keleme about tariffs, collections, calculations, or drafting messages"
        emptySubtitle="Get live Finance summaries, policy explanations, or help drafting clear accounting communications."
        placeholder="Ask about fee tariffs, Chapa payments, arrears, refunds, or general math & writing..."
      />
    </div>
  );
}
