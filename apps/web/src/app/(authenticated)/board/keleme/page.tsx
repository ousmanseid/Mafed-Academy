'use client';

import React from 'react';
import Link from 'next/link';
import { Sparkles, ArrowLeft } from 'lucide-react';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const BOARD_SUGGESTED_QUESTIONS = [
  'Summarize latest institutional KPIs & Board pack readiness',
  'What fee tariffs and staffing summaries are active?',
  'Summarize institutional governance boundaries across Board, Director, and Super Admin',
  'Draft a concise board trustee briefing summary',
];

export default function KelemeBoardAdvisorPage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>Trustee Intelligence</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Keleme Board Advisory &amp; Strategic Planning Copilot
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Institutional KPIs, strategic briefings, governance guidelines, and executive communication support
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#DFB478]" />
            <span>Keleme Advisory Interface</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Board Governance Prompts
          </h3>

          <div className="space-y-2">
            {BOARD_SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void chat.sendMessage(q)}
                className="w-full text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-[#0B1843] text-xs text-slate-700 transition-all cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            emptyTitle="Ask Keleme for strategic analysis or general help"
            emptySubtitle="Review Board KPIs, fee and staffing summaries, governance policies, or draft strategic briefs."
            placeholder="Ask about institutional metrics, bylaws, strategic analysis, or general questions..."
          />
        </div>
      </div>
    </div>
  );
}
