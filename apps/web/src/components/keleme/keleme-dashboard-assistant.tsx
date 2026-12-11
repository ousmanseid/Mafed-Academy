'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ActorCode } from '@mafed/shared';
import { ArrowUpRight, Maximize2, MessageSquare, RefreshCw, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import type { KelemeChatMessage } from '@/lib/keleme-client';
import { KelemeConversationToolbar, KelemeMessageExtras } from './keleme-chat-controls';

/** Role-relevant starter prompts. Answers are always produced by the Keleme backend for the signed-in actor. */
export const KELEME_SUGGESTIONS_BY_ACTOR: Partial<Record<ActorCode, string[]>> = {
  [ActorCode.ACT_01]: ['Summarize current system and integration health', 'How do I deactivate a user account?', 'Where can I review the audit trail?'],
  [ActorCode.ACT_02]: ['How do I set up a new academic year and terms?', 'How do I publish a school-wide announcement?', 'Where do I manage section capacity?'],
  [ActorCode.ACT_03]: ['Which approvals are waiting for me?', 'How does fee tariff approval work?', 'Give me a summary of admissions this year'],
  [ActorCode.ACT_04]: ['How do I register an approved applicant as a student?', 'How do I link a guardian to a student?', 'How do I issue a student digital ID?'],
  [ActorCode.ACT_05]: ['Which applications need document review?', 'How do I request a correction from an applicant?', 'What happens after I approve an application?'],
  [ActorCode.ACT_06]: ['What are the steps after a candidate accepts a contract?', 'How do I schedule an interview?', 'How is a new employee account activated?'],
  [ActorCode.ACT_07]: ['How do I create a fee tariff for a grade?', 'How is a Chapa payment verified?', 'Where can I see outstanding balances?'],
  [ActorCode.ACT_08]: ['Show my assigned classes and subjects', 'How do I record period attendance?', 'How do I submit marks for review?'],
  [ActorCode.ACT_09]: ['Show my assigned classes and subjects', 'How do I review submitted marks for my department?', 'Where are lesson plans waiting for review?'],
  [ActorCode.ACT_10]: ['Show my assigned classes and subjects', 'How do I monitor attendance across my grade?', 'Which students are on academic probation?'],
  [ActorCode.ACT_11]: ['What fees do I currently owe?', 'Show my timetable for today', 'How is my attendance this term?'],
  [ActorCode.ACT_12]: ["What fees are outstanding for my children?", "How is my child's attendance?", 'How do I pay school fees with Chapa?'],
  [ActorCode.ACT_13]: ['What is the status of my application?', 'What documents are required for admission?', 'How do I pay the registration fee?'],
  [ActorCode.ACT_14]: ['How do I help a user who cannot sign in?', 'How do I escalate an incident to the Super Admin?', 'Where can I check email delivery problems?'],
  [ActorCode.ACT_15]: ['Summarize the latest institutional performance', 'What policies are pending review?', 'Where are the financial summaries?'],
  [ActorCode.ACT_16]: ['How do I filter the audit trail by actor?', 'What does the audit trail record?', 'How long are audit records kept?'],
};

const FALLBACK_SUGGESTIONS = ['What can you help me with here?', 'How do I contact the Registrar Office?'];

const PATH_PATTERN = /(?:^|[\s(`'"])(\/[a-z0-9-]+(?:\/[a-z0-9-]+)*)/g;

/**
 * In-app pages mentioned in an answer that this user may open (only hrefs from the user's own
 * navigation are accepted, so Keleme can never link to a page the actor is not authorized for).
 */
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

export interface KelemeDashboardAssistantProps {
  user: { actorCode: ActorCode; name: string };
  /** Actor's full Keleme workspace page, when one exists. */
  fullPageHref?: string;
  focus?: string;
  /** label by href for every page the user may navigate to. */
  navigableLabels?: Record<string, string>;
}

/**
 * Floating Keleme assistant shown at the bottom-right of every authenticated dashboard.
 * It is mounted once in the persistent authenticated layout, so the conversation survives
 * page navigation; it talks only to the real Keleme backend, which scopes answers to the
 * signed-in actor and has no authority to approve or change records.
 */
export function KelemeDashboardAssistant({ user, fullPageHref, focus, navigableLabels = {} }: KelemeDashboardAssistantProps) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  const initialMessages = useMemo<KelemeChatMessage[]>(() => [], []);
  const chat = useKelemeChat({ persistentConversations: hasOpened, initialMessages });
  const { messages, isLoading } = chat;

  const allowedHrefs = useMemo(() => new Set(Object.keys(navigableLabels)), [navigableLabels]);
  const suggestions = KELEME_SUGGESTIONS_BY_ACTOR[user.actorCode] ?? FALLBACK_SUGGESTIONS;

  // The actor's full Keleme page already shows the same assistant; avoid a second launcher there.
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
  }, [messages.length, isLoading, isOpen]);

  const open = () => {
    setHasOpened(true);
    setIsOpen(true);
  };

  const handleSend = async (prompt?: string) => {
    const text = (prompt ?? chat.inputText).trim();
    if (!text || isLoading) return;
    await chat.sendMessage(prompt);
  };

  if (onFullPage) return null;

  return (
    <>
      {/* Launcher: same look and placement as the landing-page Keleme button. */}
      <div
        className={cn(
          'fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-[45] flex items-center gap-3 transition-all duration-200',
          isOpen ? 'pointer-events-none opacity-0 translate-y-2' : 'opacity-100 translate-y-0',
        )}
      >
        <div className="hidden md:flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-[#D4DCF0] px-3.5 py-1.5 rounded-lg shadow-lg text-xs font-semibold text-[#0B1843] select-none pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-[#540518]" />
          <span>Ask Keleme</span>
        </div>
        <button
          ref={launcherRef}
          type="button"
          onClick={open}
          data-testid="keleme-floating-launcher"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-label="Open Keleme AI Assistant"
          tabIndex={isOpen ? -1 : 0}
          className="w-14 h-14 rounded-full bg-[#0B1843] text-white hover:bg-[#540518] border-2 border-[#DFB478] shadow-2xl flex items-center justify-center transition-colors group relative cursor-pointer"
        >
          <MessageSquare className="w-6 h-6 text-[#DFB478] transition-transform duration-300 group-hover:scale-110" />
          <span className="absolute top-0 right-0 w-3.5 h-3.5 bg-[#540518] border-2 border-[#DFB478] rounded-full" />
        </button>
      </div>

      {hasOpened && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Keleme AI Assistant"
          aria-hidden={!isOpen}
          data-testid="keleme-floating-panel"
          className={cn(
            'fixed z-[55] flex flex-col overflow-hidden bg-white border border-slate-200 shadow-2xl origin-bottom-right transition-all duration-200 ease-out',
            'inset-x-2 bottom-2 top-16 rounded-2xl sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[400px] sm:h-[min(620px,calc(100vh-6rem))]',
            isOpen ? 'opacity-100 scale-100 translate-y-0' : 'pointer-events-none opacity-0 scale-95 translate-y-3 invisible',
          )}
        >
          <header className="flex items-center justify-between gap-3 px-4 py-3 bg-stitch-primary text-white shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-full bg-[#0B1843] border-2 border-[#DFB478] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#DFB478]" />
              </span>
              <div className="min-w-0">
                <h2 className="font-heading text-sm font-bold text-white leading-tight">Keleme AI Assistant</h2>
                <p className="text-[11px] text-stitch-gold-300 truncate">{focus || 'School assistant'} · answers for your role only</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {fullPageHref && (
                <Link
                  href={fullPageHref}
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10"
                  aria-label="Open the full Keleme workspace"
                  title="Open full workspace"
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
                className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close Keleme"
                title="Close (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          <div className="px-3 pt-2 shrink-0 border-b border-slate-100">
            <KelemeConversationToolbar
              conversations={chat.conversations}
              activeConversationId={chat.activeConversationId}
              historyLoading={chat.historyLoading}
              onSelectConversation={(id) => void chat.selectConversation(id)}
              onNewConversation={chat.startNewConversation}
              onDeleteConversation={(id) => void chat.removeConversation(id)}
            />
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-3 bg-slate-50" aria-live="polite">
            {messages.length === 0 && (
              <div className="text-center px-4 py-6">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-stitch-primary-50 text-stitch-primary flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-800">Hello{user.name ? `, ${user.name.split(/\s+/)[0]}` : ''}</p>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Ask about school procedures or your own records. Keleme only sees what your account is allowed to see.
                </p>
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.sender === 'user';
              const paths = !isUser && !msg.error ? extractNavigablePaths(msg.text, allowedHrefs) : [];
              return (
                <div key={msg.id} className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}>
                  <div
                    className={cn(
                      'max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-sm',
                      isUser
                        ? 'bg-stitch-primary text-white rounded-br-sm'
                        : msg.error
                          ? 'bg-red-50 text-red-800 border border-red-200 rounded-bl-sm'
                          : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm',
                    )}
                  >
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    {!isUser && (
                      <KelemeMessageExtras
                        message={msg}
                        onRetry={(prompt) => void handleSend(prompt)}
                        onRate={chat.rateMessage}
                      />
                    )}
                    {paths.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {paths.map((href) => (
                          <button
                            key={href}
                            type="button"
                            onClick={() => router.push(href)}
                            className="inline-flex items-center gap-1 rounded-full border border-stitch-primary-200 bg-stitch-primary-50 px-2.5 py-1 text-[11px] font-semibold text-stitch-primary hover:bg-stitch-primary-100 cursor-pointer"
                          >
                            <ArrowUpRight className="w-3 h-3" />
                            {navigableLabels[href] || href}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className={cn('mt-1 text-[10px]', isUser ? 'text-slate-300' : 'text-slate-400')}>{msg.timestamp}</div>
                  </div>
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 px-1" role="status">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-stitch-gold" />
                <span>Keleme is thinking…</span>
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
                  className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-stitch-primary-50 hover:text-stitch-primary text-slate-700 border border-slate-200 transition-colors text-left cursor-pointer disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-3 bg-white border-t border-slate-200 shrink-0"
          >
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={chat.inputText}
                onChange={(e) => chat.setInputText(e.target.value)}
                maxLength={2000}
                placeholder="Ask Keleme…"
                aria-label="Message Keleme"
                className="flex-1 min-w-0 text-[13px] px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-stitch-primary/30 focus:border-stitch-primary text-slate-900 placeholder-slate-400"
              />
              <button
                type="submit"
                disabled={isLoading || !chat.inputText.trim()}
                className="p-2.5 rounded-xl bg-stitch-primary text-white hover:bg-stitch-primary-700 disabled:opacity-40 transition-colors shadow-sm cursor-pointer"
                aria-label="Send"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-400">
              <ShieldCheck className="w-3 h-3" />
              Keleme can guide you but cannot approve, pay or change records.
            </p>
          </form>
        </section>
      )}
    </>
  );
}
