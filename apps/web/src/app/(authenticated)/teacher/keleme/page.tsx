'use client';

import React, { useState } from 'react';
import { Sparkles, Send, ShieldCheck, AlertTriangle, FileCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { queryKelemeAssistant, type KelemeChatMessage } from '@/lib/keleme-client';

const SUGGESTED_QUERIES = [
  'Suggest formative assessment rubrics aligned with Ethiopian secondary curriculum',
  'Summarize attendance intervention thresholds under institutional policy BR-008',
  'Explain separation of duties rule IC-05 for mark submission and moderation',
  'Draft a weekly lesson plan structure for mixed-ability STEM sections',
];

export default function TeacherKelemePage() {
  const [messages, setMessages] = useState<KelemeChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const handleSend = async (queryText?: string) => {
    const query = queryText || inputText;
    if (!query.trim()) return;

    setMessages((prev) => [
      ...prev,
      { id: `msg-${Date.now()}`, sender: 'user', text: query, timestamp: 'Just now' },
    ]);
    if (!queryText) setInputText('');
    setIsThinking(true);

    try {
      const resp = await queryKelemeAssistant(query);
      setMessages((prev) => [...prev, resp]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'keleme',
          text: 'Unable to reach Keleme AI service.',
          timestamp: 'Just now',
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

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
          Role-scoped pedagogical guidance grounded in institutional policies and curriculum standards.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex flex-col gap-4">
          <Card className="p-5 bg-white border-slate-200 shadow-sm min-h-[380px] flex flex-col justify-between">
            <div className="space-y-3 overflow-y-auto max-h-[420px]">
              {messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  <Sparkles className="w-8 h-8 text-[#D99B26] mx-auto mb-2" />
                  <p className="font-bold text-slate-700">Ask Keleme for curriculum pacing or institutional policy help</p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-2xl text-xs max-w-[85%] ${
                      m.sender === 'user'
                        ? 'ml-auto bg-[#0C3B2E] text-white'
                        : 'bg-slate-100 text-slate-800 border border-slate-200'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.citedSources && m.citedSources.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-200 flex flex-wrap gap-1.5">
                        {m.citedSources.map((src) => (
                          <span
                            key={`${src.documentId}-${src.chunkIndex ?? 0}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-mono"
                          >
                            <FileCheck className="w-3 h-3" /> {src.documentTitle}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.isEscalated && m.escalationOffice && (
                      <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>ERR-13 Escalated to: {m.escalationOffice}</span>
                      </div>
                    )}
                  </div>
                ))
              )}
              {isThinking && (
                <div className="text-xs text-slate-500 italic">Keleme is analyzing institutional knowledge...</div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex gap-2 pt-4 border-t border-slate-100 mt-4"
            >
              <Input
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Ask about curriculum guidelines, grading rules, or lesson plans..."
                className="text-xs"
              />
              <Button
                type="submit"
                disabled={isThinking || !inputText.trim()}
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
                  onClick={() => void handleSend(q)}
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
