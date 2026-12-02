'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  ArrowLeft,
  TrendingUp,
  Send,
  BarChart3,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '@/components/keleme/keleme-chat-controls';

interface BoardScenario {
  id: string;
  title: string;
  category: string;
  query: string;
  analysis: string;
  financialImpact: string;
}

const BOARD_SUGGESTED_QUESTIONS = [
  'Summarize institutional governance boundaries across Board, Director, and Super Admin',
  'What approved policies govern fee tariffs, refunds, and financial reserves?',
  'Explain audit log immutability and retention controls for trustee oversight',
];

export default function KelemeBoardAdvisorPage() {
  const PREBUILT_SCENARIOS: BoardScenario[] = [];
  const [selectedScenario, setSelectedScenario] = useState<BoardScenario | null>(
    PREBUILT_SCENARIOS[0] ?? null,
  );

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

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isLoading) return;
    void sendMessage();
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>MOD-16 Trustee Intelligence</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Keleme Board Advisory &amp; Strategic Planning Copilot
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Grounded institutional intelligence, governance compliance checks, and strategic policy guidance
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-purple-600" />
            <span>Keleme Advisory Interface</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Governance Inquiries */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Board Governance Prompts
          </h3>

          <div className="space-y-2">
            {BOARD_SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendMessage(q)}
                className="w-full text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-stitch-primary text-xs text-slate-700 transition-all cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {PREBUILT_SCENARIOS.length > 0 && (
            <div className="space-y-2.5 pt-2">
              {PREBUILT_SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedScenario(s)}
                  className={`w-full text-left p-4 rounded-xl border transition-all ${
                    selectedScenario?.id === s.id
                      ? 'bg-stitch-primary text-white border-stitch-primary shadow-md'
                      : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {s.category}
                    </span>
                    <BarChart3 className="w-3.5 h-3.5 opacity-70" />
                  </div>
                  <h4 className="font-bold text-xs">{s.title}</h4>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Connected Keleme Workspace */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-6 bg-white border-stitch-border space-y-4 flex flex-col min-h-[460px]">
            <KelemeConversationToolbar
              conversations={conversations}
              activeConversationId={activeConversationId}
              historyLoading={historyLoading}
              onSelectConversation={(id) => void selectConversation(id)}
              onNewConversation={startNewConversation}
              onDeleteConversation={(id) => void removeConversation(id)}
            />

            <div className="flex-1 overflow-y-auto space-y-3 max-h-[380px]">
              {messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  <TrendingUp className="w-8 h-8 text-stitch-gold-700 mx-auto mb-2" />
                  <p className="font-bold text-slate-700">Keleme Strategic Analysis:</p>
                  <p className="mt-1">Ask Keleme about approved school governance, audit, or fiscal policies.</p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-2xl text-xs max-w-[88%] ${
                      m.sender === 'user'
                        ? 'ml-auto bg-stitch-primary text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                    }`}
                  >
                    <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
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
              {isLoading && <p className="text-xs text-slate-500 italic">Analyzing approved board governance documents...</p>}
            </div>

            <form onSubmit={handleCustomSubmit} className="pt-3 border-t border-slate-100 space-y-2">
              <label className="text-xs font-bold text-slate-800 block">
                Ask Keleme for Strategic Planning or Governance Guidance:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ask about fee bylaws, scholarship policies, or governance rules..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  className="flex-1 px-3.5 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
                <button
                  type="submit"
                  disabled={isLoading || !inputText.trim()}
                  className="px-4 py-2 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-600 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Consult</span>
                </button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
