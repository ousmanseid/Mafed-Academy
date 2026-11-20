'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  X,
  Send,
  ShieldCheck,
  Building,
  Mail,
  Clock,
  BookOpen,
  AlertTriangle,
  FileCheck,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { ActorCode } from '@mafed/shared';

export interface KelemeCitation {
  docId: string;
  title: string;
  version: number;
}

export interface KelemeMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  citations?: string[];
  isEscalated?: boolean;
  escalationOffice?: string;
  confidence?: number;
  piiRedacted?: boolean;
}

export interface KelemeDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: ActorCode | string;
  userName?: string;
}

const DEFAULT_SUGGESTIONS = [
  'What are the official tuition payment deadlines for 2026/27?',
  'What documents are mandatory for Grade 9 admission screening?',
  'What is the passing score percentage policy?',
  'Where is the Bole Bulbula Campus Registrar Office located?',
];

const INITIAL_MESSAGES: KelemeMessage[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    text: 'Salam! I am Keleme, the MAFED Academy Grounded Read-Only AI Assistant. I can assist you with official school policies, admissions criteria, academic schedules, and institutional regulations verified by school leadership.',
    timestamp: 'Just now',
    citations: ['MAFED-REG-2026-v1'],
    confidence: 0.99,
  },
];

export const KelemeDrawer: React.FC<KelemeDrawerProps> = ({
  isOpen,
  onClose,
  userRole = 'ACT-01',
  userName = 'User',
}) => {
  const [messages, setMessages] = useState<KelemeMessage[]>(INITIAL_MESSAGES);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [queryCount, setQueryCount] = useState(1);

  if (!isOpen) return null;

  const handleSend = async (questionText?: string) => {
    const textToSend = questionText || inputValue.trim();
    if (!textToSend || isLoading) return;

    const userMsg: KelemeMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    setIsLoading(true);
    setQueryCount((prev) => prev + 1);

    // Realistic grounded institutional response simulation
    setTimeout(() => {
      let assistantMsg: KelemeMessage;
      const lower = textToSend.toLowerCase();

      if (lower.includes('tuition') || lower.includes('fee') || lower.includes('payment') || lower.includes('cbe')) {
        assistantMsg = {
          id: `asst-${Date.now()}`,
          sender: 'assistant',
          text: 'According to Institutional Finance Policy Section 4.2 (2026/27), tuition fees are payable in Ethiopian Birr (ETB) through integrated CBE Birr, Telebirr, or direct bank deposit. Official receipts are issued electronically with dual verification.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations: ['DOC-FIN-2026-001 v1', 'DOC-FIN-2026-004 v1'],
          confidence: 0.98,
          piiRedacted: false,
        };
      } else if (lower.includes('admission') || lower.includes('grade 9') || lower.includes('document')) {
        assistantMsg = {
          id: `asst-${Date.now()}`,
          sender: 'assistant',
          text: 'Per Admissions Policy MOD-03 (IC-01/IC-02), all applicants require a verified birth certificate, official grade transcript, and valid parent/guardian Ethiopian National ID (FIDA). Entrance assessment passing score is set at 60%.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations: ['DOC-ADM-2026-002 v1'],
          confidence: 0.95,
          piiRedacted: false,
        };
      } else if (lower.includes('passing') || lower.includes('mark') || lower.includes('score')) {
        assistantMsg = {
          id: `asst-${Date.now()}`,
          sender: 'assistant',
          text: 'Under Academic Regulation IC-05/IC-06, term passing score requires a minimum composite score of 50.0%. Mark adjustments require dual leadership approval from the Department Head and School Director.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations: ['DOC-ACA-2026-003 v1'],
          confidence: 0.96,
          piiRedacted: false,
        };
      } else {
        // Institutional Office Escalation (ERR-13)
        assistantMsg = {
          id: `asst-${Date.now()}`,
          sender: 'assistant',
          text: 'Notice [ERR-13]: This query falls outside grounded documents approved for Keleme AI or requires official administrative determination. In accordance with SMIS governance, this matter is escalated to the responsible campus office.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isEscalated: true,
          escalationOffice: 'Registrar & Academic Affairs Office',
          citations: ['DOC-GOV-2026-ESC'],
          confidence: 0.40,
        };
      }

      setMessages((prev) => [...prev, assistantMsg]);
      setIsLoading(false);
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Drawer Header */}
        <div className="p-4 bg-stitch-primary text-white border-b border-stitch-primary-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-stitch-gold text-slate-900 flex items-center justify-center font-bold shadow">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-heading font-bold text-sm tracking-wide">Keleme AI Assistant</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  Read-Only RAG
                </span>
              </div>
              <p className="text-[11px] text-stitch-primary-200">
                Grounded Institutional Intelligence · Bole Campus
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stitch-primary-200 hover:text-white hover:bg-stitch-primary-800 transition-colors"
            title="Close Assistant (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Security & Authority Banner (SC-25..28, UP-11) */}
        <div className="bg-amber-50/80 border-b border-amber-200/80 px-4 py-2 flex items-center justify-between text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
            <span className="font-medium text-[11px]">
              Grounded exclusively on approved documents. Zero database write authority.
            </span>
          </div>
          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300">
            {userRole}
          </span>
        </div>

        {/* Conversation Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';

            return (
              <div
                key={msg.id}
                className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl p-3.5 text-xs shadow-sm leading-relaxed',
                    isUser
                      ? 'bg-stitch-primary text-white rounded-br-sm'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
                  )}
                >
                  <p>{msg.text}</p>

                  {/* Grounded Citation Badges */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5 items-center">
                      <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        <BookOpen className="w-3 h-3 text-stitch-primary" /> Citations:
                      </span>
                      {msg.citations.map((cite) => (
                        <span
                          key={cite}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1"
                        >
                          <FileCheck className="w-2.5 h-2.5 text-emerald-600" />
                          {cite}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* ERR-13 Escalation Card */}
                  {msg.isEscalated && (
                    <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 space-y-2">
                      <div className="flex items-center gap-1.5 font-bold text-xs text-red-800">
                        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                        <span>Office Escalation Required</span>
                      </div>
                      <div className="text-[11px] space-y-1">
                        <div className="flex items-center gap-2">
                          <Building className="w-3.5 h-3.5 text-red-700" />
                          <span className="font-semibold">{msg.escalationOffice}</span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-600">
                          <Mail className="w-3.5 h-3.5 text-slate-500" />
                          <span>Bole Bulbula Campus Admin Bldg · info@mafedschool.edu.et</span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-600">
                          <Clock className="w-3.5 h-3.5 text-slate-500" />
                          <span>Mon–Fri 8:30 AM – 5:00 PM (EAT)</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Meta / Timestamp */}
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{msg.timestamp}</span>
                    {msg.confidence !== undefined && (
                      <span className="font-mono text-[9px] text-slate-500">
                        Conf: {(msg.confidence * 100).toFixed(0)}% · PII Screened
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-500 p-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-stitch-gold" />
              <span>Keleme is searching approved institutional knowledge chunks...</span>
            </div>
          )}
        </div>

        {/* Quick Suggestion Pills */}
        <div className="p-3 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
          {DEFAULT_SUGGESTIONS.map((sug, i) => (
            <button
              key={i}
              type="button"
              disabled={isLoading}
              onClick={() => handleSend(sug)}
              className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-stitch-primary-50 hover:text-stitch-primary text-slate-700 border border-slate-200 transition-colors text-left truncate max-w-full"
            >
              {sug}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-white border-t border-slate-200">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask Keleme about admissions, fees, calendar, rules..."
              className="flex-1 text-xs px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-stitch-primary/30 focus:border-stitch-primary text-slate-900 placeholder-slate-400"
            />
            <button
              type="submit"
              disabled={isLoading || !inputValue.trim()}
              className="p-2.5 rounded-xl bg-stitch-primary text-white hover:bg-stitch-primary-700 disabled:opacity-40 transition-colors shadow-sm"
              title="Send Prompt"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
            <span>Rate Limit: {queryCount}/15 queries · Reset in 60s</span>
            <span className="font-medium text-slate-500">MAFED SMIS v1.0 Grounded</span>
          </div>
        </div>
      </div>
    </div>
  );
};
