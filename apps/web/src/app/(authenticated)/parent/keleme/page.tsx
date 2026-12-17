'use client';

import React from 'react';
import {
  Sparkles,
  BookOpen,
  CreditCard,
  UserCheck,
  Lightbulb,
  ShieldCheck,
  GraduationCap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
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
    text: `Hello! I'm Keleme, your Family Academic & School Advisor at Mafed Academy. I can help you review your verified children's results, attendance, and fees — and help with study explanations, messages, or general questions.`,
    timestamp: 'Just now',
  },
];

export default function ParentKelemePage() {
  const { activeWard, wards, selectChild } = useParentStore();

  const chat = useKelemeChat({
    persistentConversations: true,
    initialMessages: INITIAL_MESSAGES,
  });

  return (
    <div className="space-y-6">
      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Keleme Family Advisor shows information strictly for your verified linked children alongside general educational assistance."
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#07102E]/40 p-6 rounded-2xl border border-[#0B1843]/40 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2 text-[#DFB478] text-sm font-semibold mb-1">
            <Sparkles className="w-4 h-4" />
            <span>Family Academic &amp; School Guidance</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Keleme Family Academic Advisor</h1>
          <p className="text-slate-200/80 text-sm mt-1">
            Clarification on school policies, your verified children’s progress, fees, and everyday help.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-[#07102E]/60 p-2 rounded-xl border border-[#DFB478]/40">
          <GraduationCap className="w-5 h-5 text-[#DFB478] ml-1" />
          <div className="text-xs text-slate-200">
            <span className="text-[#DFB478] font-semibold">Active Student:</span>
            <select
              value={activeWard.studentCode}
              onChange={(e) => selectChild(e.target.value)}
              className="ml-2 bg-[#07102E] text-white font-medium text-xs px-2.5 py-1 rounded-lg border border-white/20 focus:outline-none"
            >
              {wards.map((w) => (
                <option key={w.studentCode} value={w.studentCode}>
                  {w.fullName} ({w.grade})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            heightClass="h-[620px]"
            emptyTitle="Ask Keleme about your linked children or general topics"
            emptySubtitle={`Check results, fees, attendance, or get help supporting ${activeWard.firstName}'s studies.`}
            placeholder={`Ask about ${activeWard.firstName}'s records, school fees, study tips, or write a message...`}
          />
        </div>

        <div className="space-y-6">
          <Card className="bg-[#07102E]/30 border-[#0B1843]/40 p-5 rounded-2xl">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm mb-3">
              <Lightbulb className="w-4 h-4 text-amber-400" />
              <span>Recommended Topics</span>
            </h3>
            <div className="space-y-2">
              {PRESET_PARENT_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void chat.sendMessage(q)}
                  className="w-full text-left p-3 rounded-xl bg-[#07102E]/40 hover:bg-[#07102E]/80 border border-[#0B1843]/50 hover:border-[#DFB478] text-xs text-slate-200 transition-all leading-snug cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </Card>

          <Card className="bg-[#07102E]/30 border-[#0B1843]/40 p-5 rounded-2xl space-y-3">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm">
              <ShieldCheck className="w-4 h-4 text-[#DFB478]" />
              <span>Family Portal Quick Guide</span>
            </h3>
            <div className="space-y-1.5 text-xs text-slate-200">
              <div className="flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5 text-[#DFB478]" />
                <span>Test + Assignment + Final Exam (/60)</span>
              </div>
              <div className="flex items-center gap-2">
                <CreditCard className="w-3.5 h-3.5 text-[#DFB478]" />
                <span>10-Month Tuition Schedule</span>
              </div>
              <div className="flex items-center gap-2">
                <UserCheck className="w-3.5 h-3.5 text-[#DFB478]" />
                <span>Verified Guardian Link Protection</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
