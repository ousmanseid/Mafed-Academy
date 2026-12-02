'use client';

import React from 'react';
import { Sparkles, Send, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '@/components/keleme/keleme-chat-controls';
import { KelemeGovernanceConsole } from '@/components/keleme/keleme-governance-console';

const SUGGESTED_QUERIES = [
  'Summarize statutory rule BR-021 on exclusive Director hiring and appointment authority',
  'Explain separation of duties across Department Head, Head of Grade, and Registrar mark publication',
  'Show my Director overview pending hiring decisions and active appointments',
  'Outline immutable governance restrictions and appeal restoration procedures under TC-058',
];

export default function DirectorKelemePage() {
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
          Keleme Executive Strategy · MOD-14 / ACT-03
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Keleme Executive Governance Assistant
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          School-wide policy intelligence, compliance verification, and approved RAG knowledge base governance.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 p-5 bg-white border-slate-200 shadow-sm min-h-[420px] flex flex-col justify-between">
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
                <p className="font-bold text-slate-700">Ask Keleme about governance rules, staffing policies, or compliance</p>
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
            {isLoading && <p className="text-xs text-slate-500 italic">Analyzing institutional knowledge...</p>}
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
              placeholder="Ask executive governance question..."
              className="text-xs"
            />
            <Button
              type="submit"
              disabled={isLoading || !inputText.trim()}
              className="bg-[#0C3B2E] text-white text-xs font-bold px-4 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </Card>

        <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3 h-fit">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
            <span>Executive Prompts</span>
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

      {/* Complete Knowledge Repository, Chunks, Retrieval Test, Monitoring, Error & Feedback Governance */}
      <KelemeGovernanceConsole mode="director" />
    </div>
  );
}
