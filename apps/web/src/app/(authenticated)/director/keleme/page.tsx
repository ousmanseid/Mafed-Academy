'use client';

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';
import { KelemeGovernanceConsole } from '@/components/keleme/keleme-governance-console';

const SUGGESTED_QUERIES = [
  'Which fee tariffs or hiring requests await my approval?',
  'Summarize institutional enrollment, attendance & collection rates',
  'Explain separation of duties across Department Head, Head of Grade, and Registrar mark publication',
  'Draft an executive circular welcoming teachers and families to Bole Bulbula Campus',
];

export default function DirectorKelemePage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Keleme
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            emptyTitle="Ask Keleme"
            placeholder="Ask a question..."
          />
        </div>

        <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3 h-fit">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
            <span>Suggestions</span>
          </h2>
          <div className="space-y-2">
            {SUGGESTED_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void chat.sendMessage(q)}
                className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-[#0B1843] hover:bg-[#F2F4FA]/40 text-xs text-slate-700 transition-colors cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </Card>
      </div>

      <KelemeGovernanceConsole mode="director" />
    </div>
  );
}
