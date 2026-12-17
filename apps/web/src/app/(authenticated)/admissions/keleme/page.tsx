'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const SUGGESTED_QUERIES = [
  'Summarize current admission pipeline & pending document reviews',
  'What documents are required for Grade 9 vs Grade 10+ transfer applicants?',
  'Does paying the application fee approve admission?',
  'Draft a warm welcome & next-steps email for an admitted family',
];

export default function AdmissionsKelemePage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
            Admissions AI Advisor
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Keleme Admissions Policy Advisor
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Live admissions intake insight, applicant criteria guidance, and family communication assistance.
          </p>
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
        emptyTitle="Ask Keleme about admissions or general tasks"
        emptySubtitle="Check intake pipeline statistics, Grade 9/10+ eligibility rules, or draft applicant communications."
        placeholder="Ask about eligibility, transfer requirements, intake pipeline, or write an email..."
      />
    </div>
  );
}
