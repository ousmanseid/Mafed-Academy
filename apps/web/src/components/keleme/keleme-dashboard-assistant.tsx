'use client';

import { useT } from '@/lib/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/components/ui/link';
import { usePathname, useRouter } from 'next/navigation';
import { ActorCode } from '@mafed/shared';
import { ArrowUpRight, Maximize2, MessageSquare, Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import type { KelemeChatMessage } from '@/lib/keleme-client';
import {
  KelemeChatComposer,
  KelemeConversationToolbar,
  KelemeErrorBanner,
  KelemeMessageExtras,
} from './keleme-chat-controls';
import { KelemeMarkdownContent, KelemeTypingDots } from './keleme-markdown';

/** Role-relevant starter prompts combined with general intelligence. */
export const KELEME_SUGGESTIONS_BY_ACTOR: Partial<Record<ActorCode, string[]>> = {
  [ActorCode.ACT_01]: ['Summarize current system and integration health', 'Show recent audit telemetry & locked accounts', 'What is artificial intelligence?'],
  [ActorCode.ACT_02]: ['Show current academic year, grades, streams & subjects', 'Summarize active admissions & campus staffing', 'Write a concise parent announcement notice'],
  [ActorCode.ACT_03]: ['Which fee tariffs or hiring requests await my approval?', 'Summarize institutional enrollment, attendance & collection rates', 'What is pending on my Director appeals queue?'],
  [ActorCode.ACT_04]: ['How do I register an approved applicant as a student?', 'How do I verify a guardian-student link?', 'What marks packages are waiting for Registrar publication?'],
  [ActorCode.ACT_05]: ['Summarize current admission pipeline & pending document reviews', 'What evidence is required for Grade 9 vs Grade 10+ transfer applicants?', 'Does paying the application fee approve admission?'],
  [ActorCode.ACT_06]: ['Which accepted contracts are ready for HR teacher onboarding?', 'Summarize active vacancies & pending leave requests', 'Draft a professional interview invitation email'],
  [ActorCode.ACT_07]: ['Which fee tariffs are waiting for Director approval?', 'Summarize school fee collections, outstanding arrears & pending refunds', 'What does owner policy say about new-applicant registration fees?'],
  [ActorCode.ACT_08]: ['Show my assigned classes, subjects & student counts', 'Show my published teaching timetable', 'Help me design a clear classroom lesson outline'],
  [ActorCode.ACT_09]: ['Show my department teacher coverage & pending mark approvals', 'Which department teachers are awaiting assignment?', 'Why can a Department Head not approve their own marks?'],
  [ActorCode.ACT_10]: ['Show my grade section capacity, coverage & pending packages', 'Which students in my grade have active probation alerts?', 'Show attendance trends across my appointed grade'],
  [ActorCode.ACT_11]: ['What is my semester rank and published results?', 'Compare my previous semester results', 'Explain JavaScript async/await with examples'],
  [ActorCode.ACT_12]: ['List my verified linked children and permissions', 'Show my child published semester results & attendance', 'What fees are outstanding for my children?'],
  [ActorCode.ACT_13]: ['What is the status of my admission application?', 'Explain the Mafed Academy admission process', 'What documents are required for Grade 9 admission?'],
  [ActorCode.ACT_14]: ['Summarize open IT support tickets, locked accounts & workstation health', 'How do I handle a locked account or activation issue?', 'Write a concise incident update for staff'],
  [ActorCode.ACT_15]: ['Summarize latest institutional KPIs & Board pack readiness', 'What fee tariffs and staffing summaries are active?', 'What are the boundaries of School Board access?'],
};

const FALLBACK_SUGGESTIONS = ['What can you help me with?', 'Explain artificial intelligence in simple terms'];

const PUBLIC_SUGGESTIONS = [
  'Explain the Mafed Academy admission process',
  'What documents are required for Grade 9 admission?',
  'How do I track my application or contact the campus?',
];

const PATH_PATTERN = /(?:^|[\s(`'"])(\/[a-z0-9-]+(?:\/[a-z0-9-]+)*)/g;

export function extractNavigablePaths(text: string, allowedHrefs: ReadonlySet<string>): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(PATH_PATTERN)) {
    const path = (match[1] ?? '').replace(/\/+$/, '');
    if (!path) continue;
    if (allowedHrefs.has(path) && !found.includes(path)) found.push(path);
    if (found.length >= 3) break;
  }
  return found;
}

interface KelemeMessageRowProps {
  msg: KelemeChatMessage;
  allowedHrefs: ReadonlySet<string>;
  navigableLabels: Record<string, string>;
  onNavigate: (href: string) => void;
  onRetry: (prompt: string) => void;
  onRegenerate: (id: string) => void;
  onRate: (messageId: string, rating: 'helpful' | 'not_helpful', comment?: string) => Promise<void>;
}

const KelemeMessageRow = React.memo(function KelemeMessageRow({
  msg,
  allowedHrefs,
  navigableLabels,
  onNavigate,
  onRetry,
  onRegenerate,
  onRate,
}: KelemeMessageRowProps) {
  const tr = useT();
  const isUser = msg.sender === 'user';
  const paths = useMemo(
    () => (!isUser && !msg.error ? extractNavigablePaths(msg.text, allowedHrefs) : []),
    [isUser, msg.error, msg.text, allowedHrefs],
  );
  return (
    <div className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}>
      <div
        className={cn(
          'rounded-2xl px-3.5 py-2.5 shadow-xs leading-relaxed',
          isUser
            ? 'max-w-[85%] bg-[#0B1843] text-white rounded-br-sm text-[13px]'
            : msg.error
              ? 'max-w-[94%] bg-red-50 text-red-800 border border-red-200 rounded-bl-sm text-[13px]'
              : 'max-w-[94%] bg-white text-slate-800 border border-slate-200/90 rounded-bl-sm',
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{tr(msg.text)}</p>
        ) : (
          <KelemeMarkdownContent text={tr(msg.text)} isStreaming={msg.isStreaming} />
        )}
        {!isUser && (
          <KelemeMessageExtras
            message={msg}
            onRetry={onRetry}
            onRegenerate={onRegenerate}
            onRate={onRate}
          />
        )}
        {paths.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {paths.map((href) => (
              <button
                key={href}
                type="button"
                onClick={() => onNavigate(href)}
                className="inline-flex items-center gap-1 rounded-full border border-[#D4DCF0] bg-[#F2F4FA] px-2.5 py-1 text-[11px] font-semibold text-[#0B1843] hover:bg-slate-200/70 cursor-pointer"
              >
                <ArrowUpRight className="w-3 h-3" />
                {navigableLabels[href] || href}
              </button>
            ))}
          </div>
        )}
        <div className={cn('mt-1 text-[10px]', isUser ? 'text-slate-300' : 'text-slate-500')}>{msg.timestamp}</div>
      </div>
    </div>
  );
});

export interface KelemeDashboardAssistantProps {
  user: { actorCode?: ActorCode; name: string };
  /** Public visitor on the landing page: answers only, nothing is saved to an account. */
  guest?: boolean;
  fullPageHref?: string;
  focus?: string;
  navigableLabels?: Record<string, string>;
  /** Mounted by the launcher at the moment somebody opens the chat (keleme-launcher.tsx). */
  startOpen?: boolean;
}

export function KelemeDashboardAssistant({ user, guest = false, fullPageHref, focus, navigableLabels = {}, startOpen = false }: KelemeDashboardAssistantProps) {
  const tr = useT();
  const pathname = usePathname() || '';
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(startOpen);
  const [hasOpened, setHasOpened] = useState(startOpen);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  const initialMessages = useMemo<KelemeChatMessage[]>(() => [], []);
  const chat = useKelemeChat({ persistentConversations: hasOpened && !guest, initialMessages });
  const { messages, isLoading } = chat;

  const allowedHrefs = useMemo(() => new Set(Object.keys(navigableLabels)), [navigableLabels]);
  const suggestions = guest
    ? PUBLIC_SUGGESTIONS
    : (user.actorCode && KELEME_SUGGESTIONS_BY_ACTOR[user.actorCode]) || FALLBACK_SUGGESTIONS;

  const onFullPage = Boolean(fullPageHref && (pathname === fullPageHref || pathname.startsWith(`${fullPageHref}/`)));

  useEffect(() => {
    if (onFullPage) setIsOpen(false);
  }, [onFullPage]);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 120);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        launcherRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, isLoading, isOpen]);

  const open = () => {
    setHasOpened(true);
    setIsOpen(true);
  };

  const { sendMessage, regenerateResponse, rateMessage } = chat;
  const handleSend = useCallback(async (prompt?: string) => {
    const text = (prompt ?? chat.inputText).trim();
    if (!text || isLoading) return;
    await sendMessage(prompt);
  }, [chat.inputText, isLoading, sendMessage]);

  const handleNavigate = useCallback((href: string) => router.push(href), [router]);
  const handleRetry = useCallback((prompt: string) => { void handleSend(prompt); }, [handleSend]);
  const handleRegenerate = useCallback((id: string) => { void regenerateResponse(id); }, [regenerateResponse]);

  if (onFullPage) return null;

  return (
    <>
      <div data-keleme-launcher
        className={cn(
          'fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-[45] flex items-center gap-3 transition-all duration-200',
          isOpen ? 'pointer-events-none opacity-0 translate-y-2' : 'opacity-100 translate-y-0',
        )}
      >
        <button
          ref={launcherRef}
          type="button"
          onClick={open}
          data-testid="keleme-floating-launcher"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-label={tr('Open Keleme AI Assistant')}
          tabIndex={isOpen ? -1 : 0}
          className="flex h-12 items-center gap-2 rounded-full border border-stitch-gold-300 bg-white pl-1.5 pr-1.5 md:pr-4 text-sm font-semibold text-stitch-primary shadow-stitch-hover transition-colors hover:border-stitch-gold hover:bg-stitch-gold-50 cursor-pointer"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-stitch-gold-100 text-stitch-gold-700">
            <MessageSquare className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className="hidden md:inline">{tr('Ask Keleme')}</span>
        </button>
      </div>

      {hasOpened && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={tr('Keleme AI Assistant')}
          aria-hidden={!isOpen}
          data-testid="keleme-floating-panel"
          className={cn(
            'fixed z-[55] flex flex-col overflow-hidden bg-white border border-slate-200 shadow-2xl origin-bottom-right transition-all duration-200 ease-out',
            'inset-x-2 bottom-2 top-16 rounded-2xl sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[440px] sm:h-[min(660px,calc(100dvh-5rem))]',
            isOpen ? 'opacity-100 scale-100 translate-y-0' : 'pointer-events-none opacity-0 scale-95 translate-y-3 invisible',
          )}
        >
          <header className="flex items-center justify-between gap-3 px-4 py-3 bg-white border-b-2 border-stitch-gold-300 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-full bg-stitch-gold-100 text-stitch-gold-700 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <h2 className="font-heading text-sm font-bold text-stitch-primary leading-tight">{tr('Keleme AI Assistant')}</h2>
                <p className="text-[11px] text-slate-600 truncate">{focus || tr('School assistant')}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {fullPageHref && (
                <Link
                  href={fullPageHref}
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-stitch-primary hover:bg-slate-100"
                  aria-label={tr('Open the full Keleme workspace')}
                  title={tr('Open full workspace')}
                >
                  <Maximize2 className="w-4 h-4" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  launcherRef.current?.focus();
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:text-stitch-primary hover:bg-slate-100 cursor-pointer"
                aria-label={tr('Close Keleme')}
                title={tr('Close (Esc)')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          <div className="px-3 pt-2 shrink-0 border-b border-slate-100">
            {guest ? (
              <div className="flex items-center justify-between pb-2 text-[11px] text-slate-500">
                <span>{tr('Sign in to keep your conversation history.')}</span>
                {messages.length > 0 && (
                  <button type="button" onClick={chat.startNewConversation} className="font-semibold text-[#0B1843] hover:text-[#540518] cursor-pointer">
                    {tr('New chat')}
                  </button>
                )}
              </div>
            ) : (
              <KelemeConversationToolbar
                conversations={chat.conversations}
                activeConversationId={chat.activeConversationId}
                historyLoading={chat.historyLoading}
                onSelectConversation={(id) => void chat.selectConversation(id)}
                onNewConversation={chat.startNewConversation}
                onDeleteConversation={(id) => chat.removeConversation(id)}
                onRenameConversation={chat.renameConversation}
                onClearHistory={chat.clearHistory}
              />
            )}
            <KelemeErrorBanner message={chat.errorBanner} onDismiss={() => chat.setErrorBanner(null)} />
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3.5 bg-slate-50/70" aria-live="polite">
            {messages.length === 0 && (
              <div className="text-center px-4 py-8">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F2F4FA] text-[#0B1843] border border-[#D4DCF0] flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-[#DFB478]" />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-800">{tr('Hello{0}', [user.name ? `, ${user.name.split(/\s+/)[0]}` : ''])}</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  {tr('Ask about Mafed Academy, your account or anything else.')}
                </p>
              </div>
            )}

            {messages.map((msg) => (
              <KelemeMessageRow
                key={msg.id}
                msg={msg}
                allowedHrefs={allowedHrefs}
                navigableLabels={navigableLabels}
                onNavigate={handleNavigate}
                onRetry={handleRetry}
                onRegenerate={handleRegenerate}
                onRate={rateMessage}
              />
            ))}

            {isLoading && !messages.some((m) => m.isStreaming) && (
              <div className="px-1">
                <KelemeTypingDots label={tr(chat.streamStatus)} />
              </div>
            )}
          </div>

          {messages.length === 0 && (
            <div className="px-3 py-2 bg-white border-t border-slate-100 flex flex-wrap gap-1.5 shrink-0">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void handleSend(s)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-[#F2F4FA] hover:text-[#0B1843] text-slate-700 border border-slate-200 transition-colors text-left cursor-pointer disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <div className="p-3 bg-white border-t border-slate-200 shrink-0">
            <KelemeChatComposer
              value={chat.inputText}
              onChange={chat.setInputText}
              onSend={() => void handleSend()}
              onStop={chat.stopGeneration}
              isLoading={isLoading}
              compact
              inputRef={inputRef}
              placeholder={tr('Message Keleme...')}
            />
          </div>
        </section>
      )}
    </>
  );
}
