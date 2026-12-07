'use client';

import React from 'react';
import { Sparkles, Send, User } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '@/components/keleme/keleme-chat-controls';
import { KelemeGovernanceConsole } from '@/components/keleme/keleme-governance-console';

export default function KelemeSecurityCopilotPage() {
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
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Sparkles className="w-4 h-4" />
          <span>MOD-14 · Keleme AI Security, Operations &amp; Provider Management</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Keleme Security Intelligence &amp; AI Control Console
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Root-level AI assistant, provider configuration, RAG index governance, interaction monitoring, and telemetry
        </p>
      </div>

      {/* Chat Window */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col h-[520px]">
        <KelemeConversationToolbar
          conversations={conversations}
          activeConversationId={activeConversationId}
          historyLoading={historyLoading}
          onSelectConversation={(id) => void selectConversation(id)}
          onNewConversation={startNewConversation}
          onDeleteConversation={(id) => void removeConversation(id)}
        />

        {/* Messages scroll area */}
        <div className="flex-1 overflow-y-auto space-y-4 p-2 text-xs">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.sender === 'keleme' && (
                <div className="w-8 h-8 rounded-full bg-stitch-primary text-[#DFB478] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-xl rounded-2xl p-4 leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-stitch-primary text-white rounded-tr-none'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-none'
                }`}
              >
                <div className="whitespace-pre-line">{msg.text}</div>
                {msg.sender === 'keleme' && (
                  <KelemeMessageExtras
                    message={msg}
                    onRetry={(prompt) => void sendMessage(prompt)}
                    onRate={rateMessage}
                  />
                )}
                <div
                  className={`mt-2 text-[10px] ${
                    msg.sender === 'user' ? 'text-stitch-primary-200' : 'text-slate-400'
                  }`}
                >
                  {msg.timestamp}
                </div>
              </div>
              {msg.sender === 'user' && (
                <div className="w-8 h-8 rounded-full bg-stitch-gold-600 text-white flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex gap-3 items-center text-slate-400 text-xs italic">
              <Sparkles className="w-4 h-4 text-stitch-gold animate-spin" />
              <span>Keleme is inspecting approved governance records and telemetry logs...</span>
            </div>
          )}
        </div>

        {/* Input box */}
        <div className="pt-3 border-t border-slate-100 flex gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void sendMessage()}
            placeholder="Ask Keleme about system health, audit logs, security rules, or navigation..."
            className="flex-1 px-4 py-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
          <button
            type="button"
            disabled={isLoading || !inputText.trim()}
            onClick={() => void sendMessage()}
            className="px-4 py-2.5 bg-stitch-primary text-white rounded-xl hover:bg-stitch-primary-600 font-bold flex items-center gap-1.5 text-xs shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Consult</span>
          </button>
        </div>
      </Card>

      {/* Super Admin Keleme Management & Provider Configuration Console */}
      <KelemeGovernanceConsole mode="superadmin" />
    </div>
  );
}
