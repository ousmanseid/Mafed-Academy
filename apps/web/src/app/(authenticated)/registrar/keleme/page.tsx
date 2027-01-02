'use client';

import React from 'react';
import { Lightbulb } from 'lucide-react';
import { Card } from '@/components/ui/card';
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
    text: `Hello! I'm Keleme. Ask me about registration, guardians, results or official notices.`,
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
      <div className="page-head flex flex-col md:flex-row md:items-center justify-between gap-4 bg-stitch-primary-950 p-6 rounded-2xl border border-stitch-primary-800 text-white">
        <div>
          <h1 className="text-2xl font-bold font-heading text-white">Keleme</h1>
        </div>
      </div>


      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            emptyTitle="Ask Keleme"
            emptySubtitle="Check enrollment and marks readiness, regulatory policies, or draft official notices."
            placeholder="Ask about student registration, guardian links, publication rules, or general topics..."
          />
        </div>

        <div className="space-y-4">
          <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-3">
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-stitch-gold-700" />
              <span>Suggested questions</span>
            </h2>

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
        </div>
      </div>
    </div>
  );
}
