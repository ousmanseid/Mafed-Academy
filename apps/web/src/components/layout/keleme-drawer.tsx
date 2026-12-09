'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  X,
  Send,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { ActorCode, getActorDisplayName } from '@mafed/shared';
import { useKelemeChat } from '../../lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '../keleme/keleme-chat-controls';

export interface KelemeCitation {
  docId: string;
  title: string;
  version: number;
}

export interface KelemeMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  citations?: string[];
  isEscalated?: boolean;
  escalationOffice?: string;
  confidence?: number;
  piiRedacted?: boolean;
}

export interface KelemeDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: ActorCode | string;
  userName?: string;
}

// ZERO-MOCK: suggestions are generic prompts; no fabricated policy content.
const DEFAULT_SUGGESTIONS = [
  'What are the official tuition payment deadlines?',
  'What documents are required for admission?',
  'What is the passing score policy?',
  'How do I contact the Registrar Office?',
];

export const KelemeDrawer: React.FC<KelemeDrawerProps> = ({
  isOpen,
  onClose,
  userRole = 'ACT-01',
}) => {
  const isAuthenticatedUser = userRole !== 'Public Visitor' && userRole !== 'ACT-PUBLIC';
  const [queryCount, setQueryCount] = useState(0);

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
  } = useKelemeChat({
    persistentConversations: isOpen && isAuthenticatedUser,
  });

  if (!isOpen) return null;

  const handleSend = async (questionText?: string) => {
    const textToSend = (questionText ?? inputText).trim();
    if (!textToSend || isLoading) return;
    setQueryCount((prev) => prev + 1);
    await sendMessage(questionText);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Drawer Header */}
        <div className="p-4 bg-stitch-primary text-white border-b border-stitch-primary-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-stitch-gold text-slate-900 flex items-center justify-center font-bold shadow">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-heading font-bold text-sm tracking-wide text-white">Keleme AI Assistant</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white/15 text-stitch-gold-300 border border-white/20">
                  Read-Only RAG
                </span>
              </div>
              <p className="text-[11px] text-stitch-primary-200">
                Grounded Institutional Intelligence · Bole Bulbula, Addis Ababa Campus
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stitch-primary-200 hover:text-white hover:bg-stitch-primary-800 transition-colors"
            title="Close Assistant (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Security & Authority Banner */}
        <div className="bg-amber-50/80 border-b border-amber-200/80 px-4 py-2 flex items-center justify-between text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="font-medium text-[11px]">
              Grounded exclusively on approved documents &amp; authorized APIs. Zero DB write authority.
            </span>
          </div>
          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
            {getActorDisplayName(userRole, String(userRole))}
          </span>
        </div>

        {isAuthenticatedUser && (
          <div className="px-4 pt-3 bg-white">
            <KelemeConversationToolbar
              conversations={conversations}
              activeConversationId={activeConversationId}
              historyLoading={historyLoading}
              onSelectConversation={(id) => void selectConversation(id)}
              onNewConversation={startNewConversation}
              onDeleteConversation={(id) => void removeConversation(id)}
            />
          </div>
        )}

        {/* Conversation Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center space-y-3 py-12">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-stitch-primary flex items-center justify-center">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800">Keleme AI Assistant</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Ask a question to search approved institutional documents. Answers are grounded in
                  verified records only.
                </p>
              </div>
            </div>
          )}
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';

            return (
              <div
                key={msg.id}
                className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}
              >
                <div
                  className={cn(
                    'max-w-[88%] rounded-2xl p-3.5 text-xs shadow-sm leading-relaxed',
                    isUser
                      ? 'bg-stitch-primary text-white rounded-br-sm'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm',
                  )}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {!isUser && (
                    <KelemeMessageExtras
                      message={msg}
                      onRetry={(prompt) => void handleSend(prompt)}
                      onRate={isAuthenticatedUser ? rateMessage : undefined}
                    />
                  )}
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{msg.timestamp}</span>
                    {typeof msg.confidence === 'number' && !msg.error && (
                      <span className="font-mono text-[9px] text-slate-500">
                        Conf: {(msg.confidence * 100).toFixed(0)}% · PII Screened
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-500 p-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-stitch-gold" />
              <span>Keleme is searching approved institutional knowledge chunks...</span>
            </div>
          )}
        </div>

        {/* Quick Suggestion Pills */}
        <div className="p-3 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
          {DEFAULT_SUGGESTIONS.map((sug, i) => (
            <button
              key={i}
              type="button"
              disabled={isLoading}
              onClick={() => void handleSend(sug)}
              className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-stitch-primary-50 hover:text-stitch-primary text-slate-700 border border-slate-200 transition-colors text-left truncate max-w-full cursor-pointer"
            >
              {sug}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-white border-t border-slate-200">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask Keleme about admissions, fees, calendar, rules..."
              className="flex-1 text-xs px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-stitch-primary/30 focus:border-stitch-primary text-slate-900 placeholder-slate-400"
            />
            <button
              type="submit"
              disabled={isLoading || !inputText.trim()}
              className="p-2.5 rounded-xl bg-stitch-primary text-white hover:bg-stitch-primary-700 disabled:opacity-40 transition-colors shadow-sm cursor-pointer"
              title="Send Prompt"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
            <span>Rate Limit: {queryCount}/15 queries · Reset in 60s</span>
            <span className="font-medium text-slate-500">MAFED SMIS Grounded</span>
          </div>
        </div>
      </div>
    </div>
  );
};
