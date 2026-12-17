'use client';

import React from 'react';
import { Sparkles, ShieldCheck, Lightbulb } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const REGISTRAR_QUICK_TOPICS = [
  'How do I register an approved applicant as a student?',
  'How do I verify a guardian-student link?',
  'What marks packages are waiting for Registrar publication?',
  'Explain the Mafed Academy assessment and semester ranking rules',
  'Write an official circular reminding parents of enrollment verification',
];

const INITIAL_MESSAGES = [
  {
    id: 'm1',
    sender: 'keleme' as const,
    text: `Hello! I'm Keleme, your Registrar & Academic Records Companion. I can help with enrollment pipelines, guardian verification rules, published marks oversight, official communications, or general questions.`,
    timestamp: 'Just now',
  },
];

export default function RegistrarKelemePage() {
  const chat = useKelemeChat({
    persistentConversations: true,
    initialMessages: INITIAL_MESSAGES,
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-stitch-primary-950 p-6 rounded-2xl border border-stitch-primary-800 text-white">
        <div>
          <div className="flex items-center gap-2 text-stitch-gold text-xs font-bold uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4" />
            <span>Regulatory &amp; Academic Records Advisor</span>
          </div>
          <h1 className="text-2xl font-bold font-heading text-white">Keleme Regulatory Companion</h1>
          <p className="text-stitch-primary-200 text-xs mt-1">
            Enrollment workflows, guardian verification rules, marks publication standards, and official writing assistance
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Verification of enrollment, guardian links, and marks publication rules before releasing official records."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            emptyTitle="Ask Keleme anything for the Registrar Office"
            emptySubtitle="Check enrollment and marks readiness, regulatory policies, or draft official notices."
            placeholder="Ask about student registration, guardian links, publication rules, or general topics..."
          />
        </div>

        <div className="space-y-4">
          <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-stitch-gold-700" />
              <span>Recommended Registrar Topics</span>
            </h3>

            <div className="space-y-2">
              {REGISTRAR_QUICK_TOPICS.map((topic, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => void chat.sendMessage(topic)}
                  className="w-full text-left p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs text-slate-700 transition-all leading-snug cursor-pointer"
                >
                  {topic}
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-2 text-xs text-slate-600">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Registrar Guidelines</span>
            </h3>
            <p className="text-[11px] leading-relaxed">
              Includes Mafed Academy bylaws, Ethiopian MoE curriculum standards, and official record verification rules.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
