'use client';

import { useT } from '@/lib/i18n';
import React from 'react';
import {
  Lightbulb,
  GraduationCap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useParentStore } from '@/lib/use-parent-store';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const PRESET_PARENT_QUESTIONS = [
  'List my verified linked children and permissions',
  'Show my child published semester results & attendance',
  'What fees are outstanding for my children?',
  'Explain how Test, Assignment, and Final (/60) grading works',
  'Help me write a respectful message to a teacher',
];

const INITIAL_MESSAGES = [
  {
    id: 'm1',
    sender: 'keleme' as const,
    text: `Hello! I'm Keleme. Ask me about your children's results, attendance or fees.`,
    timestamp: 'Just now',
  },
];

export default function ParentKelemePage() {
  const tr = useT();
  const { activeWard, wards, selectChild } = useParentStore();

  const chat = useKelemeChat({
    persistentConversations: true,
    initialMessages: INITIAL_MESSAGES,
  });

  return (
    <div className="space-y-6">

      <div className="page-head flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#0B1843] p-5 sm:p-6 rounded-2xl">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">{tr('Keleme')}</h1>
        </div>

        <div className="flex min-w-0 items-center gap-2 bg-[#07102E] p-2 rounded-xl border border-[#DFB478]/40">
          <GraduationCap className="w-5 h-5 text-[#DFB478] ml-1 shrink-0" />
          <label className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-200">
            <span className="text-[#DFB478] font-semibold">{tr('Active Student:')}</span>
            <select
              value={activeWard.studentCode}
              onChange={(e) => selectChild(e.target.value)}
              className="min-w-[9rem] bg-[#07102E] text-white font-medium text-xs px-2.5 py-1 rounded-lg border border-white/20 focus:outline-none"
            >
              {wards.map((w) => (
                <option key={w.studentCode} value={w.studentCode}>
                  {w.fullName} ({tr(w.grade)})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            heightClass="h-[620px]"
            emptyTitle={tr('Ask Keleme about your children')}
            emptySubtitle=""
            placeholder={tr('Ask about {0}\'s results, attendance or fees...', [activeWard.firstName])}
          />
        </div>

        <div className="space-y-6">
          <Card className="bg-[#0B1843] border-[#0B1843] p-5 rounded-2xl">
            <h2 className="text-white font-semibold flex items-center gap-2 text-sm mb-3">
              <Lightbulb className="w-4 h-4 text-amber-400" />
              <span>{tr('Recommended Topics')}</span>
            </h2>
            <div className="space-y-2">
              {PRESET_PARENT_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void chat.sendMessage(q)}
                  className="w-full text-left p-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 hover:border-[#DFB478] text-xs text-slate-200 transition-all leading-snug cursor-pointer"
                >
                  {tr(q)}
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
