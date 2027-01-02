'use client';

import { useT } from '@/lib/i18n';
import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCheck,
  History,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type { KelemeChatMessage, KelemeConversationSummary } from '@/lib/keleme-client';

function formatWhen(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/**
 * Conversation history: open, continue, rename or delete a saved conversation, start a new one,
 * or clear all history. Deleting asks for confirmation in place, since it cannot be undone.
 */
export function KelemeConversationToolbar({
  conversations,
  activeConversationId,
  historyLoading,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onRenameConversation,
  onClearHistory,
}: {
  conversations: KelemeConversationSummary[];
  activeConversationId: string | null;
  historyLoading?: boolean;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void | Promise<void>;
  onRenameConversation?: (id: string, title: string) => void | Promise<void>;
  onClearHistory?: () => void | Promise<void>;
}) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = conversations.find((c) => c.id === activeConversationId);

  const run = async (fn: () => void | Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-2.5 mb-2.5 border-b border-slate-100 text-xs" data-testid="keleme-history">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="keleme-history-list"
          data-testid="keleme-history-toggle"
          className="inline-flex min-w-0 items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
        >
          <History className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="truncate max-w-[190px]">{active ? tr(active.title) : tr('History')}</span>
          <span className="text-slate-500 font-normal">({historyLoading && conversations.length === 0 ? '…' : conversations.length})</span>
          {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onNewConversation();
          }}
          data-testid="keleme-new-chat"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 text-[#0B1843]" />
          <span>{tr('New chat')}</span>
        </button>
      </div>

      {open && (
        <div id="keleme-history-list" className="mt-2 rounded-xl border border-slate-200 bg-white shadow-sm">
          {historyLoading && conversations.length === 0 ? (
            <p className="px-3 py-3 text-slate-500">{tr('Loading your conversations…')}</p>
          ) : conversations.length === 0 ? (
            <p className="px-3 py-3 text-slate-500">{tr('No saved conversations yet.')}</p>
          ) : (
            <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100" data-testid="keleme-history-items">
              {conversations.map((c) => {
                const isActive = c.id === activeConversationId;
                if (renamingId === c.id) {
                  return (
                    <li key={c.id} className="px-2.5 py-2">
                      <form
                        className="flex items-center gap-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!onRenameConversation || !renameText.trim()) return;
                          void run(async () => {
                            await onRenameConversation(c.id, renameText);
                            setRenamingId(null);
                          });
                        }}
                      >
                        <input
                          autoFocus
                          value={renameText}
                          maxLength={140}
                          onChange={(e) => setRenameText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          aria-label={tr('Conversation name')}
                          className="flex-1 min-w-0 h-7 rounded-md border border-slate-300 px-2 text-[11.5px]"
                        />
                        <button type="submit" disabled={busy || !renameText.trim()} className="p-1 rounded-md text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer" aria-label={tr('Save name')}>
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => setRenamingId(null)} className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer" aria-label={tr('Cancel rename')}>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    </li>
                  );
                }
                if (confirmDeleteId === c.id) {
                  return (
                    <li key={c.id} className="px-2.5 py-2 bg-red-50/70 flex items-center justify-between gap-2">
                      <span className="text-red-800 min-w-0 truncate">{tr('Delete “{0}” permanently?', [tr(c.title)])}</span>
                      <span className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          data-testid="keleme-confirm-delete"
                          onClick={() =>
                            void run(async () => {
                              await onDeleteConversation(c.id);
                              setConfirmDeleteId(null);
                            })
                          }
                          className="px-2 py-0.5 rounded-md bg-red-700 text-white font-semibold hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                        >
                          {tr('Delete')}
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="px-2 py-0.5 rounded-md border border-slate-300 bg-white text-slate-700 cursor-pointer">
                          {tr('Cancel')}
                        </button>
                      </span>
                    </li>
                  );
                }
                return (
                  <li key={c.id} className={`group flex items-center gap-1 px-1.5 ${isActive ? 'bg-[#F2F4FA]' : 'hover:bg-slate-50'}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onSelectConversation(c.id);
                      }}
                      className="flex-1 min-w-0 text-left px-1.5 py-2 cursor-pointer"
                      title={tr(c.title)}
                    >
                      <span className={`block truncate ${isActive ? 'font-semibold text-[#0B1843]' : 'text-slate-800'}`}>{tr(c.title)}</span>
                      <span className="block text-[10px] text-slate-500">
                        {tr('{0} · {1} messages', [formatWhen(c.lastMessageAt), c.messageCount ?? 0])}
                      </span>
                    </button>
                    {onRenameConversation && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setRenamingId(c.id);
                          setRenameText(c.title);
                        }}
                        className="p-1 rounded-md text-slate-500 hover:text-[#0B1843] hover:bg-white cursor-pointer"
                        aria-label={tr('Rename {0}', [tr(c.title)])}
                        title={tr('Rename')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(null);
                        setConfirmDeleteId(c.id);
                      }}
                      className="p-1 rounded-md text-slate-500 hover:text-red-700 hover:bg-white cursor-pointer"
                      aria-label={tr('Delete {0}', [tr(c.title)])}
                      title={tr('Delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {onClearHistory && conversations.length > 0 && (
            <div className="border-t border-slate-100 px-2.5 py-2">
              {confirmClear ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-red-800">{tr('Delete all {0} conversations permanently? This cannot be undone.', [conversations.length])}</span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="keleme-confirm-clear"
                      onClick={() =>
                        void run(async () => {
                          await onClearHistory();
                          setConfirmClear(false);
                          setOpen(false);
                        })
                      }
                      className="px-2 py-0.5 rounded-md bg-red-700 text-white font-semibold hover:bg-red-800 disabled:opacity-50 cursor-pointer"
                    >
                      {tr('Clear all')}
                    </button>
                    <button type="button" onClick={() => setConfirmClear(false)} className="px-2 py-0.5 rounded-md border border-slate-300 bg-white text-slate-700 cursor-pointer">
                      {tr('Cancel')}
                    </button>
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  data-testid="keleme-clear-history"
                  className="inline-flex items-center gap-1 text-red-700 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {tr('Clear history')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Shows the latest problem (AI offline, history could not load, …) with a dismiss button. */
export function KelemeErrorBanner({ message, onDismiss }: { message: string | null; onDismiss: () => void }) {
  const tr = useT();
  if (!message) return null;
  return (
    <div role="alert" data-testid="keleme-error-banner" className="mb-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] text-red-900">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      <span className="flex-1">{tr(message)}</span>
      <button type="button" onClick={onDismiss} className="p-0.5 rounded text-red-700 hover:bg-red-100 cursor-pointer" aria-label={tr('Dismiss')}>
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/**
 * ChatGPT-style auto-growing multi-line composer with Enter-to-send, Shift+Enter newline, and Stop Generation control.
 */
export function KelemeChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  isLoading,
  placeholder = 'Message Keleme...',
  compact = false,
  inputRef: externalRef,
}: {
  value: string;
  onChange: (val: string) => void;
  onSend: () => void;
  onStop?: () => void;
  isLoading: boolean;
  placeholder?: string;
  compact?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement>;
}) {
  const tr = useT();
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const ref = externalRef ?? internalRef;

  const adjustHeight = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, compact ? 110 : 150)}px`;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isLoading && value.trim()) {
        onSend();
        if (ref.current) ref.current.style.height = 'auto';
      }
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (isLoading) return;
        if (value.trim()) {
          onSend();
          if (ref.current) ref.current.style.height = 'auto';
        }
      }}
      className="flex items-end gap-2 bg-slate-50 border border-slate-300 focus-within:border-[#0B1843] focus-within:ring-2 focus-within:ring-[#0B1843]/15 rounded-2xl px-3 py-2 transition-all"
    >
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          adjustHeight(e.target);
        }}
        onKeyDown={handleKeyDown}
        maxLength={8000}
        placeholder={placeholder}
        aria-label={tr('Message Keleme')}
        className={cn(
          'flex-1 min-w-0 resize-none bg-transparent focus:outline-none text-slate-900 placeholder:text-slate-500 leading-relaxed',
          compact ? 'text-[12.5px] py-1' : 'text-[13.5px] py-1.5',
        )}
      />

      {isLoading && onStop ? (
        <button
          type="button"
          onClick={onStop}
          aria-label={tr('Stop generating')}
          title={tr('Stop generating')}
          className="shrink-0 p-2 rounded-xl bg-[#540518] text-white hover:bg-[#6e0821] transition-colors shadow-xs cursor-pointer"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>
      ) : (
        <button
          type="submit"
          disabled={isLoading || !value.trim()}
          aria-label={tr('Send')}
          title={tr('Send message')}
          className="shrink-0 p-2 rounded-xl bg-[#0B1843] text-white hover:bg-[#16275f] disabled:opacity-35 transition-colors shadow-xs cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      )}
    </form>
  );
}

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

export function KelemeMessageExtras({
  message,
  onRetry,
  onRegenerate,
  onRate,
}: {
  message: KelemeChatMessage;
  onRetry?: (prompt: string) => void;
  onRegenerate?: (messageId: string) => void;
  onRate?: (messageId: string, rating: 'helpful' | 'not_helpful', comment?: string) => Promise<void>;
}) {
  const tr = useT();
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [comment, setComment] = useState('');
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (message.sender !== 'keleme') return null;

  const targetId =
    message.messageId ||
    (message.id && !message.id.startsWith('k-') && !message.id.startsWith('m') ? message.id : '');

  const hasSources = Boolean(
    (message.citedSources && message.citedSources.length > 0) ||
      (message.toolsUsed && message.toolsUsed.some((t) => t.ok)),
  );

  const handleCopyResponse = async () => {
    try {
      await navigator.clipboard?.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleFeedbackClick = async (rating: 'helpful' | 'not_helpful') => {
    if (!onRate || !targetId) return;
    if (rating === 'not_helpful' && !showCommentBox) {
      setShowCommentBox(true);
      return;
    }
    setSavingFeedback(true);
    setFeedbackError(null);
    try {
      await onRate(targetId, rating, comment.trim() || undefined);
      setShowCommentBox(false);
      setComment('');
    } catch (err: any) {
      setFeedbackError(tr(err?.message) || tr('Unable to save feedback.'));
    } finally {
      setSavingFeedback(false);
    }
  };

  return (
    <div className="space-y-2 mt-2">
      {message.unresolvedNotices && message.unresolvedNotices.length > 0 && (
        <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
          {message.unresolvedNotices.map((notice, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{tr('Note: {0}', [tr(notice)])}</span>
            </div>
          ))}
        </div>
      )}

      {message.isRefused && (
        <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px] flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{tr('This request cannot be completed due to school account permissions.')}</span>
        </div>
      )}

      {message.isEscalated && message.escalationOffice && (
        <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{tr('Recommended contact: {0}', [message.escalationOffice])}</span>
        </div>
      )}

      {message.stopped && (
        <p className="text-[10.5px] text-slate-500">{tr('Stopped — this partial answer was not saved to your history.')}</p>
      )}

      {message.error && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-900 text-[11px] space-y-1.5">
          {message.retryPrompt && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(message.retryPrompt!)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-red-300 text-red-800 hover:bg-red-100 font-semibold text-[11px] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{tr('Try Again')}</span>
            </button>
          )}
        </div>
      )}

      {!message.error && !message.isStreaming && (
        <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyResponse()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
              title={tr('Copy response')}
            >
              {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? tr('Copied') : tr('Copy')}</span>
            </button>

            {onRegenerate && (
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
                title={tr('Regenerate response')}
              >
                <RotateCcw className="w-3 h-3" />
                <span>{tr('Regenerate')}</span>
              </button>
            )}

            {hasSources && (
              <button
                type="button"
                onClick={() => setShowSources((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-slate-100 text-[#0B1843] font-medium transition-colors cursor-pointer"
              >
                <BookOpen className="w-3 h-3" />
                <span>{tr('Sources')}</span>
                {showSources ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
          </div>

          {onRate && targetId && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={savingFeedback}
                onClick={() => void handleFeedbackClick('helpful')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] cursor-pointer ${
                  message.feedbackRating === 'helpful'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ThumbsUp className="w-2.5 h-2.5" />
                <span>{tr('Helpful')}</span>
              </button>
              <button
                type="button"
                disabled={savingFeedback}
                onClick={() => void handleFeedbackClick('not_helpful')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] cursor-pointer ${
                  message.feedbackRating === 'not_helpful'
                    ? 'bg-red-50 border-red-300 text-red-800 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ThumbsDown className="w-2.5 h-2.5" />
                <span>{tr('Report')}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {showSources && hasSources && (
        <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap gap-1.5">
          {(message.toolsUsed ?? [])
            .filter((t) => t.ok)
            .map((tool, idx) => (
              <span
                key={`tool-${tool.toolName}-${idx}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]"
                title={tool.scope}
              >
                <FileCheck className="w-3 h-3 shrink-0" />
                {tr('School Record: {0}', [tr(tool.sourceLabel)])}
              </span>
            ))}
          {(message.citedSources ?? [])
            .filter((s) => s.kind !== 'authorized_api')
            .map((src, idx) => (
              <span
                key={`src-${src.documentId}-${src.chunkIndex ?? idx}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-white text-slate-700 border-slate-200 text-[10px]"
              >
                <BookOpen className="w-3 h-3 shrink-0 text-[#0B1843]" />
                {src.documentTitle} ({src.sourceOffice})
              </span>
            ))}
        </div>
      )}

      {showCommentBox && targetId && onRate && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={tr('Optional note on how this answer can be improved...')}
            className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] bg-white text-slate-800"
          />
          <button
            type="button"
            disabled={savingFeedback}
            onClick={async () => {
              setSavingFeedback(true);
              try {
                await onRate(targetId, 'not_helpful', comment.trim() || undefined);
                setShowCommentBox(false);
                setComment('');
              } catch (err: any) {
                setFeedbackError(tr(err?.message) || tr('Failed to save feedback.'));
              } finally {
                setSavingFeedback(false);
              }
            }}
            className="px-2.5 py-1 rounded-lg bg-[#0B1843] text-white text-[10px] font-bold cursor-pointer"
          >
            {tr('Submit')}
          </button>
        </div>
      )}
      {feedbackError && <p className="text-[10px] text-red-600">{tr(feedbackError)}</p>}
    </div>
  );
}
