'use client';

import React from 'react';
import {
  Sparkles,
  Send,
  BookOpen,
  CreditCard,
  UserCheck,
  Bot,
  User,
  Lightbulb,
  ShieldCheck,
  GraduationCap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';
import { useParentStore } from '@/lib/use-parent-store';
import { useKelemeChat } from '@/lib/use-keleme-chat';
import { KelemeConversationToolbar, KelemeMessageExtras } from '@/components/keleme/keleme-chat-controls';

const PRESET_PARENT_QUESTIONS = [
  'Show my linked children and current ward enrollment details',
  'How do I schedule an official conference with my ward’s teachers?',
  'What are the tuition payment deadlines and verified CBE / Telebirr accounts?',
  'What is the MoE 85% attendance rule for semester exam clearance?',
  'How does the dual-certified academic grading system work?',
  'How do I submit an excused medical absence note for my ward?',
];

const INITIAL_MESSAGES = [
  {
    id: 'm1',
    sender: 'keleme' as const,
    text: `Selam! I am Keleme, your AI Family Academic & Policy Advisor at MAFED Academy. I am here to assist you with policies, fee schedules, exam regulations, and your verified wards. How can I assist you today?`,
    timestamp: 'Just now',
  },
];

export default function ParentKelemePage() {
  const { activeWard, wards, selectChild } = useParentStore();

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
    <div className="space-y-6">
      {/* Boundary of Authority Banner */}
      <PrivilegeBanner
        actorCode={ActorCode.ACT_12}
        customNotice="Keleme AI Family Academic & Policy Advisor (Parent Knowledge Companion)"
      />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-emerald-950/40 p-6 rounded-2xl border border-emerald-800/40 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold mb-1">
            <Sparkles className="w-4 h-4" />
            <span>AI Family Guidance &amp; Institutional Knowledge</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Keleme Family Academic Advisor</h1>
          <p className="text-emerald-300/80 text-sm mt-1">
            Instant clarification on school policies, grading frameworks, exam regulations, and fee deadlines.
          </p>
        </div>

        {/* Multi-Child Selector */}
        <div className="flex items-center gap-2 bg-emerald-900/60 p-2 rounded-xl border border-emerald-700/50">
          <GraduationCap className="w-5 h-5 text-emerald-400 ml-1" />
          <div className="text-xs text-emerald-200">
            <span className="text-emerald-400 font-semibold">Active Ward Focus:</span>
            <select
              value={activeWard.studentCode}
              onChange={(e) => selectChild(e.target.value)}
              className="ml-2 bg-emerald-950 text-white font-medium text-xs px-2.5 py-1 rounded-lg border border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-400"
            >
              {wards.map((w) => (
                <option key={w.studentCode} value={w.studentCode}>
                  {w.fullName} ({w.grade})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chat Area (2 Columns) */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl flex flex-col h-[620px]">
            <div className="bg-white/95 rounded-xl px-3 pt-2 mb-3">
              <KelemeConversationToolbar
                conversations={conversations}
                activeConversationId={activeConversationId}
                historyLoading={historyLoading}
                onSelectConversation={(id) => void selectConversation(id)}
                onNewConversation={startNewConversation}
                onDeleteConversation={(id) => void removeConversation(id)}
              />
            </div>

            {/* Message Stream */}
            <div className="flex-1 overflow-y-auto space-y-4 pr-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-bold shadow-md ${
                      msg.sender === 'user'
                        ? 'bg-amber-600 text-white'
                        : 'bg-emerald-600 text-white border border-emerald-400'
                    }`}
                  >
                    {msg.sender === 'user' ? <User className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
                  </div>

                  <div
                    className={`max-w-[85%] rounded-2xl p-4 shadow-sm text-sm ${
                      msg.sender === 'user'
                        ? 'bg-amber-600/90 text-white rounded-tr-none'
                        : 'bg-emerald-900/60 border border-emerald-700/50 text-emerald-50 rounded-tl-none'
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{msg.text}</div>
                    {msg.sender === 'keleme' && (
                      <div className="mt-2 bg-white/95 text-slate-900 rounded-lg px-2.5 pb-1">
                        <KelemeMessageExtras
                          message={msg}
                          onRetry={(prompt) => void sendMessage(prompt)}
                          onRate={rateMessage}
                        />
                      </div>
                    )}
                    <div
                      className={`text-[10px] mt-2 font-mono ${
                        msg.sender === 'user' ? 'text-amber-200' : 'text-emerald-400/80'
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center gap-3 text-emerald-400 text-sm italic">
                  <div className="w-8 h-8 rounded-full bg-emerald-600/60 flex items-center justify-center">
                    <Bot className="w-4 h-4 animate-pulse text-white" />
                  </div>
                  <span>Keleme is formulating response with official MAFED statutes...</span>
                </div>
              )}
            </div>

            {/* Input Controls */}
            <div className="pt-4 border-t border-emerald-800/40 mt-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={`Ask Keleme about policies, ${activeWard.firstName}'s curriculum, or fee deadlines...`}
                  className="flex-1 bg-emerald-950/60 border border-emerald-700/60 rounded-xl px-4 py-3 text-sm text-white placeholder-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <Button
                  type="submit"
                  disabled={!inputText.trim() || isLoading}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-3 rounded-xl flex items-center gap-2 font-semibold shadow-md cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Ask</span>
                </Button>
              </form>
            </div>
          </Card>
        </div>

        {/* Sidebar: Recommended Prompts & Quick Reference */}
        <div className="space-y-6">
          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm mb-3">
              <Lightbulb className="w-4 h-4 text-amber-400" />
              <span>Recommended Topics</span>
            </h3>
            <div className="space-y-2">
              {PRESET_PARENT_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="w-full text-left p-3 rounded-xl bg-emerald-900/40 hover:bg-emerald-900/80 border border-emerald-800/50 hover:border-emerald-600 text-xs text-emerald-200 transition-all leading-snug cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </Card>

          <Card className="bg-emerald-950/30 border-emerald-800/40 p-5 rounded-2xl space-y-3">
            <h3 className="text-white font-semibold flex items-center gap-2 text-sm">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Authoritative Knowledge Base</span>
            </h3>
            <p className="text-xs text-emerald-300/80 leading-relaxed">
              Keleme is grounded in the authoritative MAFED School Documentation Package, Ministry of Education (MoE) Circulars, and Academic Handbook.
            </p>
            <div className="pt-2 border-t border-emerald-800/40 space-y-1.5 text-xs text-emerald-300">
              <div className="flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                <span>MoE 85% Exam Clearance Rule</span>
              </div>
              <div className="flex items-center gap-2">
                <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
                <span>10-Month Tuition Schedule</span>
              </div>
              <div className="flex items-center gap-2">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Dual-Certified Report Cards (MOD-09)</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
