'use client';

import React from 'react';
import { Sparkles, Send, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '@/components/keleme/keleme-chat-controls';

const SUGGESTED_QUERIES = [
  'Show my classes today, assigned timetable, and pending marks or attendance',
  'Suggest formative assessment rubrics aligned with Ethiopian secondary curriculum',
  'Summarize attendance intervention thresholds under institutional policy BR-008',
  'Explain separation of duties rule IC-05 for mark submission and moderation',
];

export default function TeacherKelemePage() {
  const {
    messages,
    conversations,
    activeConversationId,
    inputText,
    setInputText,
    isLoading,
    historyLoading,
    sendMessage,
    selectConversation,
    startNewConversation,
    removeConversation,
    rateMessage,
  } = useKelemeChat({ persistentConversations: true });

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      <div className="border-b border-slate-200 pb-5">
        <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
          Keleme Instructional AI · MOD-14 / ACT-08
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Keleme Lesson Planner &amp; Policy Assistant
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Role-scoped pedagogical guidance grounded in institutional policies, your active timetable/classes, and curriculum standards.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col gap-4">
          <Card className="p-5 bg-white border-slate-200 shadow-sm min-h-[420px] flex flex-col justify-between">
            <KelemeConversationToolbar
              conversations={conversations}
              activeConversationId={activeConversationId}
              historyLoading={historyLoading}
              onSelectConversation={(id) => void selectConversation(id)}
              onNewConversation={startNewConversation}
              onDeleteConversation={(id) => void removeConversation(id)}
            />

            <div className="flex-1 space-y-3 overflow-y-auto max-h-[420px]">
              {messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  <Sparkles className="w-8 h-8 text-[#D99B26] mx-auto mb-2" />
                  <p className="font-bold text-slate-700">Ask Keleme for curriculum pacing, your teaching schedule, or policy help</p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-2xl text-xs max-w-[88%] ${
                      m.sender === 'user'
                        ? 'ml-auto bg-[#0C3B2E] text-white'
                        : 'bg-slate-100 text-slate-800 border border-slate-200'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.sender === 'keleme' && (
                      <KelemeMessageExtras
                        message={m}
                        onRetry={(prompt) => void sendMessage(prompt)}
                        onRate={rateMessage}
                      />
                    )}
                  </div>
                ))
              )}
              {isLoading && (
                <div className="text-xs text-slate-500 italic">Keleme is analyzing institutional knowledge &amp; authorized records...</div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="flex gap-2 pt-4 border-t border-slate-100 mt-4"
            >
              <Input
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Ask about your classes, timetable, grading rules, or lesson plans..."
                className="text-xs"
              />
              <Button
                type="submit"
                disabled={isLoading || !inputText.trim()}
                className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 text-xs font-bold px-4 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </Button>
            </form>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
              <span>Suggested Queries</span>
            </h2>
            <div className="space-y-2">
              {SUGGESTED_QUERIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-[#0C3B2E] hover:bg-emerald-50/40 text-xs text-slate-700 transition-colors cursor-pointer"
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
