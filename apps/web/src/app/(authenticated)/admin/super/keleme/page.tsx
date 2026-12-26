'use client';

import React from 'react';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';
import { KelemeGovernanceConsole } from '@/components/keleme/keleme-governance-console';

export default function KelemeSecurityCopilotPage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Keleme
        </h1>
      </div>

      <KelemeWorkspaceChat
        chat={chat}
        emptyTitle="Ask Keleme"
        placeholder="Ask a question..."
      />

      <KelemeGovernanceConsole mode="superadmin" />
    </div>
  );
}
