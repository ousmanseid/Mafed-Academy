'use client';

import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeWorkspaceChat } from '@/components/keleme/keleme-workspace-chat';

const SUGGESTED_QUERIES = [
  'Show my classes today, assigned timetable, and pending marks or attendance',
  'Suggest formative assessment rubrics aligned with Ethiopian secondary curriculum',
  'Write a clear unit lesson plan outline with classroom examples',
  'Explain separation of duties rule IC-05 for mark submission and moderation',
];

export default function TeacherKelemePage() {
  const chat = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0B1843] bg-[#F2F4FA] px-2.5 py-1 rounded-md border border-[#D4DCF0]">
          Keleme Instructional AI
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Keleme Lesson Planner &amp; Policy Assistant
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Pedagogical guidance, lesson preparation, curriculum help, and your active timetable, classes, and school policies.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <KelemeWorkspaceChat
            chat={chat}
            emptyTitle="Ask Keleme for lesson planning, general help, or your teaching schedule"
            emptySubtitle="Get help drafting lessons, writing parent/student messages, or checking your classes and grading rules."
            placeholder="Ask about your classes, timetable, lesson plans, coding/STEM topics, or grading rules..."
          />
        </div>

        <div className="space-y-4">
          <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0B1843]" />
              <span>Suggested Queries</span>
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
    </div>
  );
}
