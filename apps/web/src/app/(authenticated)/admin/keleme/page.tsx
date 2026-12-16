'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

export default function KelemeOperationsCopilotPage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Sparkles className="w-4 h-4" />
          <span>Keleme AI Operations &amp; Scheduling Copilot</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Keleme Operational Intelligence &amp; Timetable Advisor
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          AI copilot for campus scheduling, staffing summaries, announcements, and everyday productivity
        </p>
      </div>

      <KelemeWorkspaceChat
        chat={chat}
        emptyTitle="Ask Keleme about campus operations or anything else"
        emptySubtitle="Check school structures, draft notices, analyze operational metrics, or get help with general tasks."
        placeholder="Ask about room conflicts, academic calendar, announcements, or any general question..."
      />
    </div>
  );
}
