'use client';

import React from 'react';
import {
  Sparkles,
  Send,
  Bot,
  User,
  Lightbulb,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '@/components/keleme/keleme-chat-controls';

const PRESET_QUESTIONS = [
  'Show my current enrollment status and section assignment',
  'How are my Semester 1, Semester 2, and Annual Averages & Ranks calculated?',
  'What is the attendance threshold for final exam eligibility?',
  'What is the policy for late assignment submissions?',
  'How do I submit a service request or check my timetable?',
];

const INITIAL_MESSAGES = [
  {
    id: 'm1',
    sender: 'keleme' as const,
    text: `Hello! I am Keleme, your AI Academic Advisor & Learning Companion at MAFED Academy. How can I assist you today with your coursework, school policies, or study planning?`,
    timestamp: 'Just now',
  },
];

export default function StudentKelemePage() {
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
    persistentConversations: true,
    initialMessages: INITIAL_MESSAGES,
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stitch-border shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4 text-stitch-gold" />
            <span>Institutional AI Academic Advisor &amp; Student Learning Assistant</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Keleme AI Student Companion
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Grounded in MAFED institutional policies, Ethiopian MoE curriculum guidelines, and your authorized student portal
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_11}
        customNotice="Keleme Student Academic Advisor: Keleme is an AI companion designed for curriculum assistance and policy guidance. For formal administrative decisions, submit an official service ticket to the Registrar."
      />

      {/* Preset Question Suggestions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {PRESET_QUESTIONS.map((q, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void sendMessage(q)}
            className="p-3.5 bg-white border border-stitch-border rounded-xl text-left hover:border-stitch-primary hover:bg-stitch-surface/50 transition-all text-xs text-slate-700 font-medium flex items-start gap-2 shadow-2xs cursor-pointer"
          >
            <Lightbulb className="w-4 h-4 text-stitch-gold-700 shrink-0 mt-0.5" />
            <span className="line-clamp-2">{q}</span>
          </button>
        ))}
      </div>

      {/* Interactive Chat Window */}
      <Card className="p-6 bg-white border-stitch-border space-y-4 min-h-[520px] flex flex-col justify-between">
        <KelemeConversationToolbar
          conversations={conversations}
          activeConversationId={activeConversationId}
          historyLoading={historyLoading}
          onSelectConversation={(id) => void selectConversation(id)}
          onNewConversation={startNewConversation}
          onDeleteConversation={(id) => void removeConversation(id)}
        />

        {/* Messages Container */}
        <div className="flex-1 space-y-4 overflow-y-auto max-h-[500px] pr-2">
          {messages.map((m) => {
            const isKeleme = m.sender === 'keleme';
            return (
              <div
                key={m.id}
                className={`flex items-start gap-3 ${
                  isKeleme ? '' : 'flex-row-reverse'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                    isKeleme
                      ? 'bg-gradient-to-br from-stitch-primary to-stitch-primary-800 text-stitch-gold shadow-inner'
                      : 'bg-slate-800 text-white'
                  }`}
                >
                  {isKeleme ? <Bot className="w-4 h-4" /> : <User className="w-4 h-4" />}
                </div>

                <div
                  className={`max-w-2xl p-4 rounded-2xl text-xs leading-relaxed ${
                    isKeleme
                      ? 'bg-slate-50 border border-slate-200 text-slate-800'
                      : 'bg-stitch-primary text-white shadow-xs'
                  }`}
                >
                  <p className="whitespace-pre-line">{m.text}</p>
                  {isKeleme && (
                    <KelemeMessageExtras
                      message={m}
                      onRetry={(prompt) => void sendMessage(prompt)}
                      onRate={rateMessage}
                    />
                  )}
                  <span
                    className={`text-[9px] font-mono mt-1.5 block ${
                      isKeleme ? 'text-slate-400' : 'text-white/60'
                    }`}
                  >
                    {m.timestamp}
                  </span>
                </div>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-400 italic">
              <Sparkles className="w-3.5 h-3.5 text-stitch-gold animate-spin" />
              <span>Keleme is formulating response...</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="pt-4 border-t border-slate-100 flex items-center gap-2"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask Keleme about exam formulas, attendance rules, assignment deadlines, or your status..."
            className="flex-1 text-xs p-3 rounded-xl border border-slate-300 bg-white font-normal focus:ring-2 focus:ring-stitch-primary outline-hidden"
          />
          <Button
            type="submit"
            disabled={!inputText.trim() || isLoading}
            className="bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-700 px-4 py-3 h-auto cursor-pointer"
          >
            <Send className="w-4 h-4 mr-1" />
            Ask Keleme
          </Button>
        </form>
      </Card>
    </div>
  );
}
