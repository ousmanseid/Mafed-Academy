'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearKelemeConversations,
  deleteKelemeConversation,
  renameKelemeConversation,
  getKelemeConversation,
  listKelemeConversations,
  queryKelemeAssistantStream,
  submitKelemeFeedback,
  type KelemeChatMessage,
  type KelemeConversationSummary,
} from './keleme-client';

export interface UseKelemeChatOptions {
  persistentConversations?: boolean;
  initialMessages?: KelemeChatMessage[];
}

const GUEST_STORAGE_KEY = 'mafed:keleme:guest-messages:v1';
const AUTH_CONV_STORAGE_KEY = 'mafed:keleme:active-conversation:v1';

export function useKelemeChat(options: UseKelemeChatOptions = {}) {
  const { persistentConversations = true, initialMessages = [] } = options;

  const [messages, setMessages] = useState<KelemeChatMessage[]>(initialMessages);
  const [conversations, setConversations] = useState<KelemeConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const restoredRef = useRef(false);

  const refreshConversations = useCallback(async () => {
    if (!persistentConversations) return;
    setHistoryLoading(true);
    try {
      const list = await listKelemeConversations();
      setConversations(list);

      // On first mount after page reload, restore active conversation cleanly if it still belongs to the user
      if (!restoredRef.current && typeof window !== 'undefined') {
        restoredRef.current = true;
        const savedId = window.sessionStorage.getItem(AUTH_CONV_STORAGE_KEY);
        if (savedId && list.some((c) => c.id === savedId)) {
          try {
            const detail = await getKelemeConversation(savedId);
            setActiveConversationId(detail.conversation.id);
            if (detail.messages.length > 0) {
              setMessages(detail.messages);
            }
          } catch {
            window.sessionStorage.removeItem(AUTH_CONV_STORAGE_KEY);
          }
        }
      }
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not load your Keleme conversations.');
    } finally {
      setHistoryLoading(false);
    }
  }, [persistentConversations]);

  useEffect(() => {
    if (persistentConversations) {
      void refreshConversations();
    } else if (typeof window !== 'undefined' && !restoredRef.current) {
      restoredRef.current = true;
      try {
        const raw = window.sessionStorage.getItem(GUEST_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMessages(parsed);
          }
        }
      } catch {
        // Ignore corrupt guest cache
      }
    }
  }, [persistentConversations, refreshConversations]);

  useEffect(() => {
    if (!persistentConversations && typeof window !== 'undefined') {
      try {
        const toSave = messages.filter((m) => !m.isStreaming && !m.error).slice(-24);
        window.sessionStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(toSave));
      } catch {
        // Ignore storage quota issues
      }
    }
  }, [messages, persistentConversations]);

  const stopGeneration = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsLoading(false);
    setStreamStatus(null);
    setMessages((prev) => prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)));
  }, []);

  const sendMessage = useCallback(
    async (explicitPrompt?: string) => {
      const prompt = (explicitPrompt ?? inputText).trim();
      if (!prompt || isLoading) return;

      const priorHistory = messages
        .filter((m) => !m.error && !m.isStreaming && m.text.trim().length > 0)
        .slice(-14)
        .map((m) => ({
          sender: m.sender,
          content: m.text,
        }));

      const userMsg: KelemeChatMessage = {
        id: `u-${Date.now()}`,
        sender: 'user',
        text: prompt,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        conversationId: activeConversationId,
      };
      const streamingPlaceholderId = `k-stream-${Date.now()}`;
      const controller = new AbortController();
      abortRef.current = controller;

      setMessages((prev) => [...prev, userMsg]);
      if (!explicitPrompt) setInputText('');
      setErrorBanner(null);
      setStreamStatus('Thinking...');
      setIsLoading(true);

      try {
        const reply = await queryKelemeAssistantStream(
          prompt,
          activeConversationId,
          (ev) => {
            if (ev.type === 'status' || ev.type === 'tool') {
              if (ev.detail) setStreamStatus(ev.detail);
            } else if (ev.type === 'delta' && ev.text !== undefined) {
              setMessages((prev) => {
                const exists = prev.some((m) => m.id === streamingPlaceholderId);
                if (exists) {
                  return prev.map((m) =>
                    m.id === streamingPlaceholderId ? { ...m, text: ev.text!, isStreaming: true } : m,
                  );
                }
                return [
                  ...prev,
                  {
                    id: streamingPlaceholderId,
                    sender: 'keleme',
                    text: ev.text!,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    conversationId: activeConversationId,
                    isStreaming: true,
                  },
                ];
              });
            }
          },
          controller.signal,
          priorHistory,
        );

        setMessages((prev) => {
          const withoutPlaceholder = prev.filter((m) => m.id !== streamingPlaceholderId);
          return [...withoutPlaceholder, { ...reply, isStreaming: false }];
        });

        if (reply.conversationId && reply.conversationId !== activeConversationId) {
          setActiveConversationId(reply.conversationId);
          if (persistentConversations && typeof window !== 'undefined') {
            window.sessionStorage.setItem(AUTH_CONV_STORAGE_KEY, reply.conversationId);
          }
        }
        if (reply.error) {
          setErrorBanner(reply.text);
        }
        if (persistentConversations && !reply.error) {
          void refreshConversations();
        }
      } finally {
        abortRef.current = null;
        setIsLoading(false);
        setStreamStatus(null);
      }
    },
    [activeConversationId, inputText, isLoading, messages, persistentConversations, refreshConversations],
  );

  const regenerateResponse = useCallback(
    async (assistantMessageId?: string) => {
      if (isLoading) return;
      const targetIdx = assistantMessageId
        ? messages.findIndex((m) => m.id === assistantMessageId)
        : messages.length - 1;
      if (targetIdx < 0) return;

      let precedingUserPrompt: string | null = null;
      let userIdx = -1;
      for (let i = targetIdx; i >= 0; i--) {
        if (messages[i]?.sender === 'user') {
          precedingUserPrompt = messages[i]!.text;
          userIdx = i;
          break;
        }
      }
      if (!precedingUserPrompt) return;

      // Remove old assistant answer so UI regenerates cleanly in-place
      const historyBeforeTurn = messages
        .slice(0, userIdx)
        .filter((m) => !m.error && !m.isStreaming && m.text.trim().length > 0)
        .slice(-14)
        .map((m) => ({ sender: m.sender, content: m.text }));

      setMessages((prev) => prev.slice(0, userIdx + 1));
      const streamingPlaceholderId = `k-stream-${Date.now()}`;
      const controller = new AbortController();
      abortRef.current = controller;
      setStreamStatus('Regenerating response...');
      setIsLoading(true);
      setErrorBanner(null);

      try {
        const reply = await queryKelemeAssistantStream(
          precedingUserPrompt,
          activeConversationId,
          (ev) => {
            if (ev.type === 'status' || ev.type === 'tool') {
              if (ev.detail) setStreamStatus(ev.detail);
            } else if (ev.type === 'delta' && ev.text !== undefined) {
              setMessages((prev) => {
                const exists = prev.some((m) => m.id === streamingPlaceholderId);
                if (exists) {
                  return prev.map((m) =>
                    m.id === streamingPlaceholderId ? { ...m, text: ev.text!, isStreaming: true } : m,
                  );
                }
                return [
                  ...prev,
                  {
                    id: streamingPlaceholderId,
                    sender: 'keleme',
                    text: ev.text!,
                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    conversationId: activeConversationId,
                    isStreaming: true,
                  },
                ];
              });
            }
          },
          controller.signal,
          historyBeforeTurn,
          { regenerate: true },
        );

        setMessages((prev) => {
          const withoutPlaceholder = prev.filter((m) => m.id !== streamingPlaceholderId);
          return [...withoutPlaceholder, { ...reply, isStreaming: false }];
        });
        if (reply.error) setErrorBanner(reply.text);
        else if (persistentConversations) void refreshConversations();
      } finally {
        abortRef.current = null;
        setIsLoading(false);
        setStreamStatus(null);
      }
    },
    [activeConversationId, isLoading, messages, persistentConversations, refreshConversations],
  );

  const selectConversation = useCallback(
    async (conversationId: string) => {
      if (!conversationId) return;
      setHistoryLoading(true);
      setErrorBanner(null);
      try {
        const detail = await getKelemeConversation(conversationId);
        setActiveConversationId(detail.conversation.id);
        if (typeof window !== 'undefined') {
          window.sessionStorage.setItem(AUTH_CONV_STORAGE_KEY, detail.conversation.id);
        }
        setMessages(detail.messages.length > 0 ? detail.messages : initialMessages);
      } catch (err: any) {
        setErrorBanner(err?.message || 'Unable to load conversation.');
      } finally {
        setHistoryLoading(false);
      }
    },
    [initialMessages],
  );

  const startNewConversation = useCallback(() => {
    stopGeneration();
    setActiveConversationId(null);
    setMessages(initialMessages);
    setErrorBanner(null);
    if (typeof window !== 'undefined') {
      if (persistentConversations) window.sessionStorage.removeItem(AUTH_CONV_STORAGE_KEY);
      else window.sessionStorage.removeItem(GUEST_STORAGE_KEY);
    }
  }, [initialMessages, persistentConversations, stopGeneration]);

  const removeConversation = useCallback(
    async (conversationId: string) => {
      try {
        await deleteKelemeConversation(conversationId);
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
          setMessages(initialMessages);
          if (typeof window !== 'undefined') {
            window.sessionStorage.removeItem(AUTH_CONV_STORAGE_KEY);
          }
        }
      } catch (err: any) {
        setErrorBanner(err?.message || 'Failed to delete conversation.');
      }
    },
    [activeConversationId, initialMessages],
  );

  const renameConversation = useCallback(async (conversationId: string, title: string) => {
    const clean = title.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    try {
      const updated = await renameKelemeConversation(conversationId, clean);
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, title: updated.title } : c)));
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not rename the conversation.');
    }
  }, []);

  /** Permanently deletes every conversation of the signed-in user (the UI asks for confirmation first). */
  const clearHistory = useCallback(async () => {
    stopGeneration();
    try {
      await clearKelemeConversations();
      setConversations([]);
      setActiveConversationId(null);
      setMessages(initialMessages);
      if (typeof window !== 'undefined') window.sessionStorage.removeItem(AUTH_CONV_STORAGE_KEY);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Could not clear your conversation history.');
    }
  }, [initialMessages, stopGeneration]);

  const rateMessage = useCallback(
    async (messageId: string, rating: 'helpful' | 'not_helpful', comment?: string) => {
      const updated = await submitKelemeFeedback(messageId, rating, comment);
      setMessages((prev) =>
        prev.map((m) =>
          m.messageId === messageId || m.id === messageId
            ? {
                ...m,
                feedbackRating: updated.feedbackRating,
                feedbackComment: updated.feedbackComment ?? null,
              }
            : m,
        ),
      );
    },
    [],
  );

  return {
    messages,
    conversations,
    activeConversationId,
    inputText,
    setInputText,
    isLoading,
    streamStatus,
    historyLoading,
    errorBanner,
    setErrorBanner,
    sendMessage,
    stopGeneration,
    regenerateResponse,
    selectConversation,
    startNewConversation,
    removeConversation,
    renameConversation,
    clearHistory,
    refreshConversations,
    rateMessage,
    persistentConversations,
  };
}
