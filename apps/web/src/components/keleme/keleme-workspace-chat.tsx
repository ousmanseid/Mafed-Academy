'use client';

import React, { useEffect, useRef } from 'react';
import { Bot, Sparkles, User } from 'lucide-react';
import { Card } from '@/components/ui/card';
import type { KelemeChatMessage, KelemeConversationSummary } from '@/lib/keleme-client';
import {
  KelemeChatComposer,
  KelemeConversationToolbar,
  KelemeErrorBanner,
  KelemeMessageExtras,
} from './keleme-chat-controls';
import { KelemeMarkdownContent, KelemeTypingDots } from './keleme-markdown';

export interface KelemeWorkspaceChatController {
  messages: KelemeChatMessage[];
  conversations: KelemeConversationSummary[];
  activeConversationId: string | null;
  inputText: string;
  setInputText: (val: string) => void;
  isLoading: boolean;
  streamStatus: string | null;
  historyLoading: boolean;
  sendMessage: (explicitPrompt?: string) => Promise<void>;
  stopGeneration: () => void;
  regenerateResponse: (assistantMessageId?: string) => Promise<void>;
  selectConversation: (conversationId: string) => Promise<void>;
  startNewConversation: () => void;
  removeConversation: (conversationId: string) => Promise<void>;
  renameConversation?: (conversationId: string, title: string) => Promise<void>;
  clearHistory?: () => Promise<void>;
  errorBanner?: string | null;
  setErrorBanner?: (msg: string | null) => void;
  persistentConversations?: boolean;
  rateMessage: (messageId: string, rating: 'helpful' | 'not_helpful', comment?: string) => Promise<void>;
}

/**
 * Shared ChatGPT-grade workspace panel used across dedicated role Keleme pages:
 * rich Markdown, code blocks with copy, tables, math, streaming cursor, typing dots,
 * Stop Generation, Copy & Regenerate controls, persistent history, and auto-scroll.
 */
export function KelemeWorkspaceChat({
  chat,
  emptyTitle = 'How can Keleme help you today?',
  emptySubtitle = 'Ask any general question, writing or analysis task, or ask about Mafed Academy.',
  placeholder = 'Message Keleme — general questions, writing, math, coding, or Mafed Academy...',
  heightClass = 'min-h-[540px] max-h-[700px]',
  className = '',
}: {
  chat: KelemeWorkspaceChatController;
  emptyTitle?: string;
  emptySubtitle?: string;
  placeholder?: string;
  heightClass?: string;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages, chat.isLoading]);

  return (
    <Card className={`p-4 sm:p-5 bg-white border-slate-200 shadow-sm flex flex-col ${heightClass} ${className}`}>
      <KelemeConversationToolbar
        conversations={chat.conversations}
        activeConversationId={chat.activeConversationId}
        historyLoading={chat.historyLoading}
        onSelectConversation={(id) => void chat.selectConversation(id)}
        onNewConversation={chat.startNewConversation}
        onDeleteConversation={(id) => chat.removeConversation(id)}
        onRenameConversation={chat.renameConversation}
        onClearHistory={chat.persistentConversations === false ? undefined : chat.clearHistory}
      />
      <KelemeErrorBanner message={chat.errorBanner ?? null} onDismiss={() => chat.setErrorBanner?.(null)} />

      <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-4 pr-1 py-2" aria-live="polite">
        {chat.messages.length === 0 && (
          <div className="py-16 text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0] flex items-center justify-center mx-auto mb-3">
              <Sparkles className="w-6 h-6 text-[#DFB478]" />
            </div>
            <p className="text-sm font-bold text-[#0B1843]">{emptyTitle}</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">{emptySubtitle}</p>
          </div>
        )}

        {chat.messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                  isUser
                    ? 'bg-[#0B1843] text-white'
                    : 'bg-[#0B1843] border border-[#DFB478] text-[#DFB478]'
                }`}
              >
                {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>

              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-[#0B1843] text-white rounded-tr-sm text-[13.5px]'
                    : msg.error
                      ? 'bg-red-50 border border-red-200 text-red-900 rounded-tl-sm text-[13.5px]'
                      : 'bg-slate-50/90 border border-slate-200/90 text-slate-800 rounded-tl-sm'
                }`}
              >
                {isUser ? (
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                ) : (
                  <KelemeMarkdownContent text={msg.text} isStreaming={msg.isStreaming} />
                )}

                {!isUser && (
                  <KelemeMessageExtras
                    message={msg}
                    onRetry={(p) => void chat.sendMessage(p)}
                    onRegenerate={(id) => void chat.regenerateResponse(id)}
                    onRate={chat.rateMessage}
                  />
                )}

                <div className={`mt-1.5 text-[10px] ${isUser ? 'text-slate-300' : 'text-slate-400'}`}>
                  {msg.timestamp}
                </div>
              </div>
            </div>
          );
        })}

        {chat.isLoading && !chat.messages.some((m) => m.isStreaming) && (
          <div className="pl-11">
            <KelemeTypingDots label={chat.streamStatus} />
          </div>
        )}
      </div>

      <div className="pt-3 mt-2 border-t border-slate-100">
        <KelemeChatComposer
          value={chat.inputText}
          onChange={chat.setInputText}
          onSend={() => void chat.sendMessage()}
          onStop={chat.stopGeneration}
          isLoading={chat.isLoading}
          placeholder={placeholder}
        />
        <p className="mt-1.5 text-[10px] text-slate-400 text-right">
          Press Enter to send · Shift+Enter for new line
        </p>
      </div>
    </Card>
  );
}
