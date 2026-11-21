'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  ShieldAlert,
  Lock,
  Database,
  Activity,
  User,
} from 'lucide-react';
import { Card } from '@/components/ui/card';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
  suggestions?: string[];
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-01',
    sender: 'keleme',
    text: 'Greetings Dr. Henok! I am Keleme, your AI Chief Information Security Officer (CISO) Copilot. I continuously monitor cryptographic key rotation schedules, Merkle audit log seals (SC-21), automated cold backup health (SC-15), and brute-force account lockout queues (SC-02). How can I assist institutional security today?',
    timestamp: '09:00 AM',
    suggestions: [
      'Verify Merkle hash continuity across the last 1,000 forensic audit logs',
      'Analyze IP 196.188.24.112 brute-force threat pattern',
      'Generate disaster recovery failover runbook for Addis Ababa replica',
      'Audit Argon2id parameters against NIST SP 800-63B standards',
    ],
  },
];

export default function KelemeSecurityCopilotPage() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const handleSendMessage = (textToSend?: string) => {
    const text = textToSend || input;
    if (!text.trim()) return;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    setTimeout(() => {
      let replyText =
        'Under MAFED Institutional Security Protocols (SC-01 through SC-30), all telemetry operates with zero-trust envelope isolation.';

      if (text.toLowerCase().includes('audit') || text.toLowerCase().includes('merkle') || text.toLowerCase().includes('hash')) {
        replyText =
          '**Forensic Merkle Audit Verification (SC-21 / SC-29):**\n1. SHA-256 hash chaining evaluated across 18,450 logged events.\n2. Merkle Root Hash: `8f7a9b0c1e2d3c4b5a6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b`.\n3. Result: 100% cryptographic continuity. Zero block deletions or retroactive modifications detected.';
      } else if (text.toLowerCase().includes('threat') || text.toLowerCase().includes('ip') || text.toLowerCase().includes('brute')) {
        replyText =
          '**Threat Intelligence Assessment (SC-02):**\nIP `196.188.24.112` initiated 5 rapid failed authentication requests targeting administrative accounts. Automated sliding-window rate limiting engaged immediately. The source IP is throttled for 15 minutes, and account lockout alerts have been dispatched to the SOC.';
      } else if (text.toLowerCase().includes('backup') || text.toLowerCase().includes('disaster') || text.toLowerCase().includes('recovery')) {
        replyText =
          '**Disaster Recovery Protocol (SC-15):**\nNightly snapshot `BKP-2026-1121-0300` (1,420.5 MB) was successfully copied to Frankfurt S3 Cold Storage and mirrored to the Addis Ababa on-premise vault. RPO stands at 3.5 hours; RTO cold boot test completed in 38 minutes.';
      }

      const kelemeMsg: ChatMessage = {
        id: `kel-${Date.now()}`,
        sender: 'keleme',
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, kelemeMsg]);
      setIsTyping(false);
    }, 900);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
          <Sparkles className="w-4 h-4" />
          <span>MOD-14 · Keleme AI Security & Threat Intelligence Copilot</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
          Keleme Security Intelligence & CISO Copilot
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Root-level AI assistant for zero-trust security architecture, cryptographic integrity, and disaster recovery
        </p>
      </div>

      {/* Chat Window */}
      <Card className="p-4 bg-white border-stitch-border flex flex-col h-[560px]">
        {/* Messages scroll area */}
        <div className="flex-1 overflow-y-auto space-y-4 p-2 text-xs">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.sender === 'keleme' && (
                <div className="w-8 h-8 rounded-full bg-stitch-primary text-[#D99B26] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-xl rounded-2xl p-4 leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-stitch-primary text-white rounded-tr-none'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-none'
                }`}
              >
                <div className="whitespace-pre-line">{msg.text}</div>
                <div
                  className={`mt-2 text-[10px] ${
                    msg.sender === 'user' ? 'text-stitch-primary-200' : 'text-slate-400'
                  }`}
                >
                  {msg.timestamp}
                </div>

                {msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-200 space-y-1.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Recommended Security Operations:
                    </span>
                    {msg.suggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => handleSendMessage(sug)}
                        className="block w-full text-left p-1.5 rounded-lg bg-white border border-slate-200 hover:border-stitch-gold text-[11px] text-slate-700 hover:text-stitch-primary transition-colors"
                      >
                        → {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {msg.sender === 'user' && (
                <div className="w-8 h-8 rounded-full bg-stitch-gold-600 text-white flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {isTyping && (
            <div className="flex gap-3 items-center text-slate-400 text-xs italic">
              <Sparkles className="w-4 h-4 text-stitch-gold animate-spin" />
              <span>Keleme is inspecting cryptographic chains and telemetry logs...</span>
            </div>
          )}
        </div>

        {/* Input box */}
        <div className="pt-3 border-t border-slate-100 flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            placeholder="Ask Keleme about Merkle audit checks, Argon2id parameters, or S3 disaster failover..."
            className="flex-1 px-4 py-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
          />
          <button
            type="button"
            onClick={() => handleSendMessage()}
            className="px-4 py-2.5 bg-stitch-primary text-white rounded-xl hover:bg-stitch-primary-600 font-bold flex items-center gap-1.5 text-xs shadow-sm"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Consult</span>
          </button>
        </div>
      </Card>
    </div>
  );
}
