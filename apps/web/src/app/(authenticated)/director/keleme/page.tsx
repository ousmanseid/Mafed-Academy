'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Bot,
  User,
  ShieldCheck,
  TrendingUp,
  Building,
  Award,
  HelpCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
}

// ZERO-MOCK: replaced fabricated fixture with empty state; live data hydration pending.
const INITIAL_MESSAGES: ChatMessage[] = [];

const SUGGESTED_QUERIES = [
  'Audit MoE assessment policy compliance (40/20/40 rule)',
  'Analyze Bole vs Saris campus gender parity indices',
  'Review faculty tenure distribution & sabbatical eligibility',
  'Summarize Cambridge IGCSE STEM pathway transition milestones',
];

export default function DirectorKelemePage() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const handleSend = async (textToSend?: string) => {
    const query = textToSend || inputText;
    if (!query.trim()) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: 'Just now',
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputText('');
    setIsThinking(true);

    try {
      const res = await fetch('/api/v1/keleme/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: query }),
      });
      const data = await res.json();

      const botMsg: ChatMessage = {
        id: `msg-resp-${Date.now()}`,
        sender: 'keleme',
        text: data.answerText || data.answer || 'Assistant unavailable',
        timestamp: 'Just now',
      };

      setMessages((prev) => [...prev, botMsg]);
    } catch {
      const errorMsg: ChatMessage = {
        id: `msg-resp-${Date.now()}`,
        sender: 'keleme',
        text: 'Assistant unavailable',
        timestamp: 'Just now',
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsThinking(false);
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#0C3B2E] bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
            Institutional AI Advisory · MOD-14 / ACT-03
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Keleme Strategic Advisory Console
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Grounded intelligence assistant for high-level institutional analysis, policy alignment, and compliance verification.
          </p>
        </div>
      </div>

      {/* Suggested Quick Prompts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SUGGESTED_QUERIES.map((promptText, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(promptText)}
            className="text-left p-3.5 rounded-2xl bg-white border border-slate-200/80 hover:border-[#0C3B2E] text-xs font-semibold text-slate-700 transition-all hover:shadow-xs flex items-center justify-between group cursor-pointer"
          >
            <span>{promptText}</span>
            <Sparkles className="w-4 h-4 text-[#D99B26] group-hover:scale-110 transition-transform shrink-0 ml-2" />
          </button>
        ))}
      </div>

      {/* Interactive Chat Window */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl shadow-sm flex flex-col h-[520px] overflow-hidden">
        {/* Chat Stream */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 max-w-2xl ${
                m.sender === 'user' ? 'ml-auto flex-row-reverse' : ''
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  m.sender === 'user'
                    ? 'bg-[#0C3B2E] text-white'
                    : 'bg-[#D99B26] text-slate-900 font-bold'
                }`}
              >
                {m.sender === 'user' ? (
                  <User className="w-4 h-4" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
              </div>

              <div
                className={`p-4 rounded-2xl text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'bg-[#0C3B2E] text-white rounded-tr-none'
                    : 'bg-slate-50 border border-slate-100 text-slate-800 rounded-tl-none whitespace-pre-line'
                }`}
              >
                {m.text}
                <span
                  className={`block text-[9px] mt-1.5 ${
                    m.sender === 'user' ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {m.timestamp}
                </span>
              </div>
            </div>
          ))}

          {isThinking && (
            <div className="flex items-center gap-2 text-xs text-slate-400 italic pl-11">
              <Sparkles className="w-3.5 h-3.5 animate-spin text-[#D99B26]" />
              Keleme is referencing institutional registers and MoE directives...
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-3">
          <Input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Inquire regarding institutional policy, academic benchmarks, or campus metrics..."
            className="bg-white rounded-xl text-xs"
          />
          <Button
            onClick={() => handleSend()}
            className="bg-[#0C3B2E] text-white hover:bg-[#0C3B2E]/90 rounded-xl px-4 text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5 text-[#D99B26]" />
            <span>Consult</span>
          </Button>
        </div>
      </Card>
    </div>
  );
}
