'use client';

import React, { useEffect, useRef } from 'react';
import { Sparkles, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ActorCode, getActorDisplayName } from '@mafed/shared';
import { useKelemeChat } from '../../lib/use-keleme-chat';
import {
  KelemeChatComposer,
  KelemeConversationToolbar,
  KelemeErrorBanner,
  KelemeMessageExtras,
} from '../keleme/keleme-chat-controls';
import { KelemeMarkdownContent, KelemeTypingDots } from '../keleme/keleme-markdown';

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

const DEFAULT_SUGGESTIONS = [
  'What can you help me with?',
  'Explain the Mafed Academy admission process',
  'Write an email to a teacher about homework',
  'How do I track my application or contact Bole Bulbula Campus?',
];

export const KelemeDrawer: React.FC<KelemeDrawerProps> = ({
  isOpen,
  onClose,
  userRole = 'ACT-01',
}) => {
  const isAuthenticatedUser = userRole !== 'Public Visitor' && userRole !== 'ACT-PUBLIC';
  const scrollRef = useRef<HTMLDivElement>(null);

  const {
    messages,
    conversations,
    activeConversationId,
    inputText,
    setInputText,
    isLoading,
    streamStatus,
    historyLoading,
    sendMessage,
    stopGeneration,
    regenerateResponse,
    selectConversation,
    startNewConversation,
    removeConversation,
    renameConversation,
    clearHistory,
    errorBanner,
    setErrorBanner,
    rateMessage,
  } = useKelemeChat({
    persistentConversations: isOpen && isAuthenticatedUser,
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, isLoading, isOpen]);

  if (!isOpen) return null;

  const handleSend = async (questionText?: string) => {
    const textToSend = (questionText ?? inputText).trim();
    if (!textToSend || isLoading) return;
    await sendMessage(questionText);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/50 backdrop-blur-xs flex justify-end" data-dialog role="dialog" aria-modal="true" aria-label="Keleme AI Assistant">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Clean Modern Header */}
        <div className="px-5 py-4 bg-[#0B1843] text-white border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#DFB478] text-[#0B1843] flex items-center justify-center font-bold shadow-xs shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-heading font-bold text-sm tracking-wide text-white">Keleme AI Assistant</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-[#DFB478] border border-white/15">
                  {getActorDisplayName(userRole, String(userRole))}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                Mafed Academy Assistant · Bole Bulbula Campus
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            title="Close Assistant (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Conversation History Controls */}
        {isAuthenticatedUser ? (
          <div className="px-4 pt-3 bg-white">
            <KelemeConversationToolbar
              conversations={conversations}
              activeConversationId={activeConversationId}
              historyLoading={historyLoading}
              onSelectConversation={(id) => void selectConversation(id)}
              onNewConversation={startNewConversation}
              onDeleteConversation={(id) => removeConversation(id)}
              onRenameConversation={renameConversation}
              onClearHistory={clearHistory}
            />
            <KelemeErrorBanner message={errorBanner} onDismiss={() => setErrorBanner(null)} />
          </div>
        ) : (
          messages.length > 0 && (
            <div className="px-4 py-2 bg-white border-b border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span>Current chat session</span>
              <button
                type="button"
                onClick={startNewConversation}
                className="font-semibold text-[#0B1843] hover:text-[#540518] cursor-pointer"
              >
                New Chat
              </button>
            </div>
          )
        )}

        {/* Conversation Stream */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-50/70">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center space-y-3 py-10 px-4">
              <div className="w-12 h-12 rounded-2xl bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0] flex items-center justify-center">
                <Sparkles className="w-6 h-6 text-[#DFB478]" />
              </div>
              <div>
                <p className="text-base font-bold text-[#0B1843]">Hello! How can I help you today?</p>
                <p className="text-xs text-slate-500 mt-1.5 max-w-sm leading-relaxed">
                  Ask me anything — general topics, writing, math, programming, or Mafed Academy
                  admissions, campus info, and school services.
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
                    'rounded-2xl px-4 py-3 shadow-xs leading-relaxed',
                    isUser
                      ? 'max-w-[85%] bg-[#0B1843] text-white rounded-br-sm text-[13.5px]'
                      : 'max-w-[94%] bg-white text-slate-800 border border-slate-200/90 rounded-bl-sm',
                  )}
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                  ) : (
                    <KelemeMarkdownContent text={msg.text} isStreaming={msg.isStreaming} />
                  )}

                  {!isUser && (
                    <KelemeMessageExtras
                      message={msg}
                      onRetry={(prompt) => void handleSend(prompt)}
                      onRegenerate={(id) => void regenerateResponse(id)}
                      onRate={isAuthenticatedUser ? rateMessage : undefined}
                    />
                  )}
                  <div className={cn('mt-1.5 text-[10px]', isUser ? 'text-slate-300' : 'text-slate-500')}>
                    {msg.timestamp}
                  </div>
                </div>
              </div>
            );
          })}

          {isLoading && !messages.some((m) => m.isStreaming) && (
            <div className="px-1">
              <KelemeTypingDots label={streamStatus} />
            </div>
          )}
        </div>

        {/* Starter Prompts */}
        {messages.length === 0 && (
          <div className="px-4 py-2.5 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
            {DEFAULT_SUGGESTIONS.map((sug, i) => (
              <button
                key={i}
                type="button"
                disabled={isLoading}
                onClick={() => void handleSend(sug)}
                className="text-[11px] px-3 py-1.5 rounded-full bg-slate-100 hover:bg-[#F2F4FA] hover:text-[#0B1843] text-slate-700 border border-slate-200 transition-colors text-left cursor-pointer"
              >
                {sug}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <div className="p-3.5 bg-white border-t border-slate-200">
          <KelemeChatComposer
            value={inputText}
            onChange={setInputText}
            onSend={() => void handleSend()}
            onStop={stopGeneration}
            isLoading={isLoading}
            placeholder="Message Keleme..."
          />
          <p className="mt-1.5 text-center text-[10px] text-slate-500">
            Mafed Academy AI Assistant · Shift+Enter for new line
          </p>
        </div>
      </div>
    </div>
  );
};
