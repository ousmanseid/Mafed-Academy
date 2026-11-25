'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Send,
  Bot,
  User,
  ArrowLeft,
  DollarSign,
  HelpCircle,
  FileSpreadsheet,
  Building2,
  ShieldAlert,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFinanceStore } from '@/lib/use-finance-store';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
}

// ZERO-MOCK: replaced fabricated fixture with empty state; live data hydration pending.
const INITIAL_MESSAGES: ChatMessage[] = [];

const PRESET_QUERIES = [
  'What are the mandatory approval rules for changing tuition fee tariffs under BR-023?',
  'Explain the policy constraint P-6 regarding physical bank deposit slips.',
  'How is tuition fee installment calculated across the academic year according to BR-026?',
  'What is the threshold for requiring School Director co-approval on refunds (D-55)?',
];

export default function KelemeFinanceAdvisorPage() {
  const { profile } = useFinanceStore();
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [inputQuery, setInputQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSend = async (text: string) => {
    if (!text.trim()) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setLoading(true);

    try {
      const res = await fetch('/api/v1/keleme/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: text }),
      });
      const data = await res.json();

      const kelemeMsg: ChatMessage = {
        id: `k-${Date.now()}`,
        sender: 'keleme',
        text: data.answerText || data.answer || 'Assistant unavailable',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, kelemeMsg]);
    } catch {
      const errorMsg: ChatMessage = {
        id: `k-${Date.now()}`,
        sender: 'keleme',
        text: 'Assistant unavailable',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto p-4 md:p-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <Link href="/finance" className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-serif">
              Keleme Finance & Bursar Advisor
            </h1>
            <Badge variant="neutral" className="bg-purple-50 text-purple-900 border-purple-200 text-xs">
              <Sparkles className="w-3 h-3 mr-1 text-purple-600" />
              MOD-14 AI Service
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Authoritative regulatory guidance for Ethiopian school finances, ERCA tax compliance, and fee reconciliation
          </p>
        </div>
      </div>

      {/* Preset Query Pills */}
      <div className="flex flex-wrap gap-2">
        {PRESET_QUERIES.map((q, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(q)}
            className="text-xs px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-stitch-gold text-slate-700 transition-colors text-left"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Container */}
      <Card className="h-[480px] flex flex-col border-slate-200 bg-white">
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 text-xs leading-relaxed ${
                m.sender === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {m.sender === 'keleme' && (
                <div className="w-8 h-8 rounded-full bg-purple-100 border border-purple-200 flex items-center justify-center shrink-0 text-purple-700">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[80%] p-3.5 rounded-xl ${
                  m.sender === 'user'
                    ? 'bg-stitch-primary text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                <div>{m.text}</div>
                <div
                  className={`text-[9px] mt-1.5 ${
                    m.sender === 'user' ? 'text-stitch-primary-200 text-right' : 'text-slate-400'
                  }`}
                >
                  {m.timestamp}
                </div>
              </div>

              {m.sender === 'user' && (
                <div className="w-8 h-8 rounded-full bg-stitch-gold/20 border border-stitch-gold/40 flex items-center justify-center shrink-0 text-slate-900 font-bold">
                  Y
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-400 italic">
              <Bot className="w-4 h-4 text-purple-500 animate-spin" />
              <span>Keleme is formulating regulatory advice...</span>
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-slate-200 flex items-center gap-2">
          <input
            type="text"
            placeholder="Ask Keleme regarding fee tariffs, deposit slip validation, or refund approvals..."
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend(inputQuery)}
            className="flex-1 text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stitch-primary"
          />
          <button
            onClick={() => handleSend(inputQuery)}
            disabled={!inputQuery.trim() || loading}
            className="p-2.5 bg-stitch-gold text-slate-950 rounded-lg hover:bg-[#c98d20] disabled:opacity-50 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </Card>
    </div>
  );
}
