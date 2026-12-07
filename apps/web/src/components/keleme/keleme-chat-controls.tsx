'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  FileCheck,
  History,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { KelemeChatMessage, KelemeConversationSummary } from '@/lib/keleme-client';

export function KelemeConversationToolbar({
  conversations,
  activeConversationId,
  historyLoading,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
}: {
  conversations: KelemeConversationSummary[];
  activeConversationId: string | null;
  historyLoading?: boolean;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <History className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <select
          aria-label="Saved Conversations"
          value={activeConversationId || ''}
          disabled={historyLoading}
          onChange={(e) => {
            if (e.target.value) onSelectConversation(e.target.value);
            else onNewConversation();
          }}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 max-w-[260px]"
        >
          <option value="">New Conversation ({conversations.length} saved)</option>
          {conversations.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title} ({c.messageCount ?? 0} msgs)
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onNewConversation}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
        >
          <MessageSquarePlus className="w-3.5 h-3.5 text-[#0B1843]" />
          <span>New Chat</span>
        </button>
        {activeConversationId && (
          <button
            type="button"
            onClick={() => onDeleteConversation(activeConversationId)}
            title="Delete current conversation"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50/70 hover:bg-red-100 text-[11px] font-semibold text-red-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function KelemeMessageExtras({
  message,
  onRetry,
  onRate,
}: {
  message: KelemeChatMessage;
  onRetry?: (prompt: string) => void;
  onRate?: (messageId: string, rating: 'helpful' | 'not_helpful', comment?: string) => Promise<void>;
}) {
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [comment, setComment] = useState('');
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  if (message.sender !== 'keleme') return null;

  const targetId = message.messageId || (message.id && !message.id.startsWith('k-') && !message.id.startsWith('m') ? message.id : '');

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
      setFeedbackError(err?.message || 'Unable to save feedback.');
    } finally {
      setSavingFeedback(false);
    }
  };

  return (
    <div className="space-y-2">
      {message.citedSources && message.citedSources.length > 0 && (
        <div className="mt-2 pt-2 border-t border-slate-200/80 flex flex-wrap gap-1.5">
          {message.citedSources.map((src, idx) => (
            <span
              key={`${src.documentId}-${src.chunkIndex ?? idx}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-mono"
            >
              <FileCheck className="w-3 h-3 shrink-0" />
              {src.documentTitle} ({src.sourceOffice})
            </span>
          ))}
        </div>
      )}

      {message.isRefused && (
        <div className="mt-2 p-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px] flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>Access or action blocked under institutional policy ({message.refusedReasonCode || 'SC-25'}).</span>
        </div>
      )}

      {message.isEscalated && message.escalationOffice && (
        <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>ERR-13 Escalated to: {message.escalationOffice}</span>
        </div>
      )}

      {message.error && (
        <div className="mt-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-900 text-[11px] space-y-1.5">
          {message.missingEnvVars && message.missingEnvVars.length > 0 && (
            <p className="font-mono text-[10px]">
              Required config: {message.missingEnvVars.join(', ')}
            </p>
          )}
          {message.retryPrompt && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(message.retryPrompt!)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-red-300 text-red-800 hover:bg-red-100 font-semibold text-[11px] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Retry Query</span>
            </button>
          )}
        </div>
      )}

      {!message.error && (message.providerMode || typeof message.latencyMs === 'number' || targetId) && (
        <div className="mt-2 pt-1.5 border-t border-slate-200/60 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
          <div className="flex items-center gap-2 font-mono">
            {message.providerMode && <span>Mode: {message.providerMode}</span>}
            {typeof message.latencyMs === 'number' && <span>{message.latencyMs}ms</span>}
            {message.piiRedacted && <span className="text-amber-700 font-semibold">PII Masked</span>}
          </div>

          {onRate && targetId && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={savingFeedback}
                onClick={() => void handleFeedbackClick('helpful')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                  message.feedbackRating === 'helpful'
                    ? 'bg-emerald-100 border-emerald-400 text-emerald-900 font-bold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ThumbsUp className="w-2.5 h-2.5" />
                <span>Helpful</span>
              </button>
              <button
                type="button"
                disabled={savingFeedback}
                onClick={() => void handleFeedbackClick('not_helpful')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] cursor-pointer ${
                  message.feedbackRating === 'not_helpful'
                    ? 'bg-red-100 border-red-300 text-red-900 font-bold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ThumbsDown className="w-2.5 h-2.5" />
                <span>Report</span>
              </button>
            </div>
          )}
        </div>
      )}

      {showCommentBox && targetId && onRate && (
        <div className="mt-2 flex items-center gap-1.5">
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional note on why this answer was unhelpful (PII scrubbed)..."
            className="flex-1 px-2 py-1 rounded border border-slate-300 text-[11px] bg-white text-slate-800"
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
                setFeedbackError(err?.message || 'Failed to save feedback.');
              } finally {
                setSavingFeedback(false);
              }
            }}
            className="px-2.5 py-1 rounded bg-slate-800 text-white text-[10px] font-bold cursor-pointer"
          >
            Submit
          </button>
        </div>
      )}
      {feedbackError && <p className="text-[10px] text-red-600">{feedbackError}</p>}
    </div>
  );
}
