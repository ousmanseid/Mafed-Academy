'use client';

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const SUGGESTED_QUERIES = [
  'Summarize open IT support tickets, locked accounts & workstation health',
  'Explain which password resets IT Support can do and which need the Super Admin',
  'Help debug a JavaScript or SQL query',
  'Write a clear scheduled maintenance notice for teachers and staff',
];

export default function ItSupportKelemePage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Keleme Tech Copilot
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Keleme Technical Operations Assistant
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Live support ticket triage, security troubleshooting, programming help, and IT communications.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            emptyTitle="Ask Keleme about IT operations, code, or troubleshooting"
            emptySubtitle="Inspect support tickets, password rules, hardware inventory, or get general engineering help."
            placeholder="Ask about tickets, password resets, scripts/programming, or IT policies..."
          />
        </div>

        <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3 h-fit">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
            <span>IT Runbook Prompts</span>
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
    </div>
  );
}
