'use client';

import React from 'react';
import { Sparkles, Send, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '@/components/keleme/keleme-chat-controls';

const SUGGESTED_QUERIES = [
  'Show my IT Support overview of open tickets and monitored workstations',
  'Explain SC-05 password reset boundaries between IT Support and Super Admin',
  'Summarize SMIS database readiness and disaster recovery compliance rules under SC-32',
  'What steps should IT Support follow before escalating a security incident ticket?',
];

export default function ItSupportKelemePage() {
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
          Keleme Tech Copilot · MOD-14 / ACT-14
        </span>
        <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
          Keleme Technical Operations Assistant
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Security runbooks, infrastructure policies, and IT incident triage guidance.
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
                <p className="font-bold text-slate-700">Ask Keleme about IT runbooks, support tickets, SC-05 controls, or hardware policy</p>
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
            {isLoading && <p className="text-xs text-slate-500 italic">Analyzing technical knowledge base &amp; support queue...</p>}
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
              placeholder="Ask IT operations, ticket queue, or troubleshooting question..."
              className="text-xs"
            />
            <Button type="submit" disabled={isLoading || !inputText.trim()} className="bg-[#0C3B2E] text-white text-xs font-bold px-4 cursor-pointer">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </Card>

        <Card className="p-5 bg-white border-slate-200 shadow-sm space-y-3 h-fit">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0C3B2E]" />
            <span>IT Runbook Prompts</span>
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
  );
}
