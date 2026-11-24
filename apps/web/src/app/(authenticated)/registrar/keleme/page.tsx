'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  BookOpen,
  ShieldCheck,
  UserCheck,
  Bot,
  User,
  Lightbulb,
  FileText,
  GraduationCap,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PrivilegeBanner } from '@/components/layout/boundary-of-authority-card';
import { ActorCode } from '@mafed/shared';

interface ChatMessage {
  id: string;
  sender: 'user' | 'keleme';
  text: string;
  timestamp: string;
}

const REGISTRAR_QUICK_TOPICS = [
  'What is the MoE 85% attendance rule for semester final exam clearance?',
  'What are the requirements for issuing an official leaving certificate (WF-18)?',
  'How does the dual-certification marks publication process work (UC-27, IC-05, IC-06)?',
  'What are the rules for permanent Student ID generation (IC-01)?',
  'What criteria must be verified before approving guardian-student links (IC-03, IC-04)?',
];

// ZERO-MOCK: fabricated policy text and canned answers removed; Keleme is served by the live API.

export default function RegistrarKelemePage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      sender: 'keleme',
      text: `Selam! I am Keleme, your Regulatory Compliance & Academic Records Companion. I can assist you with Ethiopian Ministry of Education (MoE) directives, curriculum standards, enrollment lifecycle state machines (UC-13, WF-18), and graduation audits. How can I assist your docket today?`,
      timestamp: 'Just now',
    },
  ]);

  const [inputQuery, setInputQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const handleSend = async (text: string) => {
    if (!text.trim()) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputQuery('');
    setIsTyping(true);

    try {
      const response = await fetch('/api/v1/keleme/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: text.trim() }),
      });
      const data = await response.json();

      const kelemeMsg: ChatMessage = {
        id: `k-${Date.now()}`,
        sender: 'keleme',
        text: data.answer || data.answerText || 'Assistant unavailable',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, kelemeMsg]);
    } catch {
      const kelemeMsg: ChatMessage = {
        id: `k-${Date.now()}`,
        sender: 'keleme',
        text: 'Assistant unavailable',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, kelemeMsg]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-stitch-primary-950 p-6 rounded-2xl border border-stitch-primary-800 text-white">
        <div>
          <div className="flex items-center gap-2 text-stitch-gold text-xs font-bold uppercase tracking-wider mb-1">
            <Sparkles className="w-4 h-4" />
            <span>AI Regulatory & Academic Compliance Advisor</span>
          </div>
          <h1 className="text-2xl font-bold font-heading text-white">Keleme Regulatory Companion</h1>
          <p className="text-stitch-primary-200 text-xs mt-1">
            Specialized statutory guidance grounded in Ethiopian MoE directives, school bylaws, and lifecycle state machines
          </p>
        </div>
      </div>

      <PrivilegeBanner
        actorCode={ActorCode.ACT_04}
        customNotice="Registrar Authority: Statutory verification of regulatory policies and compliance checks before releasing official records."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chat Stream (2 Cols) */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-5 bg-white border-stitch-border shadow-xs flex flex-col h-[580px]">
            <div className="flex-1 overflow-y-auto space-y-4 pr-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                      msg.sender === 'user'
                        ? 'bg-stitch-primary text-white'
                        : 'bg-stitch-gold text-stitch-primary-950 font-black'
                    }`}
                  >
                    {msg.sender === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                  </div>

                  <div
                    className={`max-w-[85%] rounded-2xl p-4 text-xs leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-stitch-primary text-white rounded-tr-none'
                        : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-none shadow-xs'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                    <div
                      className={`text-[10px] mt-2 font-mono ${
                        msg.sender === 'user' ? 'text-stitch-primary-200' : 'text-slate-400'
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>
                </div>
              ))}

              {isTyping && (
                <div className="flex items-center gap-2 text-stitch-primary text-xs italic">
                  <Bot className="w-4 h-4 animate-pulse" />
                  <span>Keleme is referencing MoE and institutional statutes...</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 mt-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend(inputQuery);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  placeholder="Ask Keleme about MoE compliance, exam thresholds, or transfer rules..."
                  className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
                <Button
                  type="submit"
                  disabled={!inputQuery.trim() || isTyping}
                  className="bg-stitch-primary hover:bg-stitch-primary-800 text-white px-4 py-2.5 rounded-xl text-xs font-bold"
                >
                  <Send className="w-3.5 h-3.5 mr-1" />
                  Ask
                </Button>
              </form>
            </div>
          </Card>
        </div>

        {/* Sidebar Topics */}
        <div className="space-y-4">
          <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-stitch-gold-700" />
              <span>Recommended Registrar Topics</span>
            </h3>

            <div className="space-y-2">
              {REGISTRAR_QUICK_TOPICS.map((topic, i) => (
                <button
                  key={i}
                  onClick={() => handleSend(topic)}
                  className="w-full text-left p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs text-slate-700 transition-all leading-snug"
                >
                  {topic}
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-5 bg-white border-stitch-border shadow-xs space-y-2 text-xs text-slate-600">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Statutory References</span>
            </h3>
            <p className="text-[11px] leading-relaxed">
              Keleme references the authoritative Ethiopian Education & Training Policy (EETP), Addis Ababa Education Bureau circulars, and MAFED SMIS specifications.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
