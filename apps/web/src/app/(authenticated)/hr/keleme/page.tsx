'use client';

import React, { useState } from 'react';
import { Sparkles, Send, User, AlertTriangle, FileCheck } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { queryKelemeAssistant, type KelemeChatMessage } from '@/lib/keleme-client';

const SUGGESTED_QUERIES = [
  'Verify statutory annual leave entitlements under Labor Proclamation 1156/2019',
  'Review teacher probation period and contract termination guidelines',
  'Audit current faculty retention rate and headcount distribution',
  'Explain rule BR-021 regarding Director hiring sign-off requirements',
];

export default function HrKelemePage() {
  const [messages, setMessages] = useState<KelemeChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);

  const handleSend = async (queryText?: string) => {
    const query = queryText || inputText;
    if (!query.trim()) return;

    const userMsg: KelemeChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: 'Just now',
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!queryText) setInputText('');
    setIsThinking(true);

    try {
      const botMsg = await queryKelemeAssistant(query);
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-resp-${Date.now()}`,
          sender: 'keleme',
          text: 'Unable to reach Keleme AI service.',
          timestamp: 'Just now',
        },
      ]);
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
            Labor Regulations AI · MOD-14 / ACT-06
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-black text-slate-900 mt-2">
            Keleme Human Resources Policy Advisor
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Grounded intelligence on Ethiopian labor proclamations, statutory leave entitlements, and hiring governance.
          </p>
        </div>
      </div>

      {/* Suggested Quick Prompts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {SUGGESTED_QUERIES.map((promptText, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void handleSend(promptText)}
            className="text-left p-3.5 rounded-2xl bg-white border border-slate-200/80 hover:border-[#0C3B2E] text-xs font-semibold text-slate-700 transition-all hover:shadow-xs flex items-center justify-between group cursor-pointer"
          >
            <span>{promptText}</span>
            <Sparkles className="w-4 h-4 text-[#D99B26] group-hover:scale-110 transition-transform shrink-0 ml-2" />
          </button>
        ))}
      </div>

      {/* Chat Console */}
      <Card className="bg-white border border-slate-200/80 rounded-3xl shadow-sm flex flex-col h-[520px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="py-16 text-center text-xs text-slate-500">
              <Sparkles className="w-8 h-8 text-[#D99B26] mx-auto mb-2" />
              <p className="font-bold text-slate-700">Ask Keleme about approved HR guidelines, contracts, or leave entitlements</p>
            </div>
          )}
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
                {m.sender === 'user' ? <User className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
              </div>

              <div
                className={`p-4 rounded-2xl text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'bg-[#0C3B2E] text-white rounded-tr-none'
                    : 'bg-slate-50 border border-slate-100 text-slate-800 rounded-tl-none whitespace-pre-line'
                }`}
              >
                {m.text}
                {m.citedSources && m.citedSources.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-200/80 flex flex-wrap gap-1.5">
                    {m.citedSources.map((src) => (
                      <span
                        key={`${src.documentId}-${src.chunkIndex ?? 0}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-mono"
                      >
                        <FileCheck className="w-3 h-3" /> {src.documentTitle} ({src.sourceOffice})
                      </span>
                    ))}
                  </div>
                )}
                {m.isEscalated && m.escalationOffice && (
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>ERR-13 Escalated to: {m.escalationOffice}</span>
                  </div>
                )}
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
              Keleme is referencing Ethiopian labor proclamations and HR registers...
            </div>
          )}
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-3">
          <Input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleSend()}
            placeholder="Inquire regarding Labor Proclamation 1156/2019, contract rules, or leave..."
            className="bg-white rounded-xl text-xs"
          />
          <Button
            onClick={() => void handleSend()}
            disabled={isThinking || !inputText.trim()}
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
