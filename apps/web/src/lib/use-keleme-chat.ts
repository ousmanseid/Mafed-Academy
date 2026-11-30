'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  deleteKelemeConversation,
  getKelemeConversation,
  listKelemeConversations,
  queryKelemeAssistant,
  submitKelemeFeedback,
  type KelemeChatMessage,
  type KelemeConversationSummary,
} from './keleme-client';

export interface UseKelemeChatOptions {
  persistentConversations?: boolean;
  initialMessages?: KelemeChatMessage[];
}

export function useKelemeChat(options: UseKelemeChatOptions = {}) {
  const { persistentConversations = true, initialMessages = [] } = options;

  const [messages, setMessages] = useState<KelemeChatMessage[]>(initialMessages);
  const [conversations, setConversations] = useState<KelemeConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const refreshConversations = useCallback(async () => {
    if (!persistentConversations) return;
    setHistoryLoading(true);
    try {
      const list = await listKelemeConversations();
      setConversations(list);
    } catch {
      // Ignore silent history fetch failures (e.g. unauthenticated guest)
    } finally {
      setHistoryLoading(false);
    }
  }, [persistentConversations]);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  const sendMessage = useCallback(
    async (explicitPrompt?: string) => {
      const prompt = (explicitPrompt ?? inputText).trim();
      if (!prompt || isLoading) return;

      const userMsg: KelemeChatMessage = {
        id: `u-${Date.now()}`,
        sender: 'user',
        text: prompt,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        conversationId: activeConversationId,
      };

      setMessages((prev) => [...prev, userMsg]);
      if (!explicitPrompt) setInputText('');
      setErrorBanner(null);
      setIsLoading(true);

      try {
        const reply = await queryKelemeAssistant(prompt, activeConversationId);
        setMessages((prev) => [...prev, reply]);
        if (reply.conversationId && reply.conversationId !== activeConversationId) {
          setActiveConversationId(reply.conversationId);
        }
        if (reply.error) {
          setErrorBanner(reply.text);
        }
        if (persistentConversations && !reply.error) {
          void refreshConversations();
        }
      } finally {
        setIsLoading(false);
      }
    },
    [activeConversationId, inputText, isLoading, persistentConversations, refreshConversations],
  );

  const selectConversation = useCallback(
    async (conversationId: string) => {
      if (!conversationId) return;
      setHistoryLoading(true);
      setErrorBanner(null);
      try {
        const detail = await getKelemeConversation(conversationId);
        setActiveConversationId(detail.conversation.id);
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
    setActiveConversationId(null);
    setMessages(initialMessages);
    setErrorBanner(null);
  }, [initialMessages]);

  const removeConversation = useCallback(
    async (conversationId: string) => {
      try {
        await deleteKelemeConversation(conversationId);
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
          setMessages(initialMessages);
        }
      } catch (err: any) {
        setErrorBanner(err?.message || 'Failed to delete conversation.');
      }
    },
    [activeConversationId, initialMessages],
  );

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
    historyLoading,
    errorBanner,
    setErrorBanner,
    sendMessage,
    selectConversation,
    startNewConversation,
    removeConversation,
    refreshConversations,
    rateMessage,
  };
}
