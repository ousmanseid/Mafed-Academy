'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';
import { KelemeGovernanceConsole } from '@/components/keleme/keleme-governance-console';

export default function KelemeSecurityCopilotPage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Sparkles className="w-4 h-4" />
          <span>Keleme AI Security, Operations &amp; Provider Management</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Keleme Security Intelligence &amp; AI Control Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Full-featured AI assistant, provider configuration, knowledge repository management, monitoring, and telemetry
        </p>
      </div>

      <KelemeWorkspaceChat
        chat={chat}
        emptyTitle="Ask Keleme anything or check system telemetry"
        emptySubtitle="Inspect system health, audit trends, policies, or ask general engineering, programming, and communication questions."
        placeholder="Ask about system health, audit logs, security controls, coding, or any general topic..."
      />

      <KelemeGovernanceConsole mode="superadmin" />
    </div>
  );
}
