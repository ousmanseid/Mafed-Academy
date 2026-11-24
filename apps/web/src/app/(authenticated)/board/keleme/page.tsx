'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  ArrowLeft,
  TrendingUp,
  DollarSign,
  Building,
  Send,
  HelpCircle,
  FileText,
  BarChart3,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface BoardScenario {
  id: string;
  title: string;
  category: string;
  query: string;
  analysis: string;
  financialImpact: string;
}

export default function KelemeBoardAdvisorPage() {
  const PREBUILT_SCENARIOS: BoardScenario[] = []; // ZERO-MOCK: fabricated records removed; live data hydration pending.

  const [selectedScenario, setSelectedScenario] = useState<BoardScenario | null>(
    PREBUILT_SCENARIOS[0] ?? null
  );
  const [customPrompt, setCustomPrompt] = useState('');
  const [customResponse, setCustomResponse] = useState<string | null>(null);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim()) return;

    setCustomResponse(
      'This simulation is not connected to a live advisory service. No analysis was generated and no record was created.'
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/board" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>School Board Executive Review</span>
            </Link>
            <span>/</span>
            <span>MOD-16 Trustee Intelligence</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Keleme Board Advisory & Strategic Planning Copilot
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Predictive institutional simulations, fiduciary runway scenario modeling, and legislative report drafting
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-purple-600" />
            <span>Keleme Advisory Interface</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Prebuilt Scenarios */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Strategic Financial & Governance Models
          </h3>

          <div className="space-y-2.5">
            {PREBUILT_SCENARIOS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSelectedScenario(s);
                  setCustomResponse(null);
                }}
                className={`w-full text-left p-4 rounded-xl border transition-all ${
                  selectedScenario?.id === s.id && !customResponse
                    ? 'bg-stitch-primary text-white border-stitch-primary shadow-md'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      selectedScenario?.id === s.id && !customResponse
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {s.category}
                  </span>
                  <BarChart3 className="w-3.5 h-3.5 opacity-70" />
                </div>
                <h4 className="font-bold text-xs">{s.title}</h4>
                <p
                  className={`text-[11px] mt-1 line-clamp-2 ${
                    selectedScenario?.id === s.id && !customResponse ? 'text-white/80' : 'text-slate-500'
                  }`}
                >
                  {s.query}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Simulation Workspace */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-6 bg-white border-stitch-border space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  {customResponse ? 'Executive Inquiry Analysis' : selectedScenario?.title || 'No scenario selected'}
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {customResponse ? 'Interactive Copilot' : selectedScenario?.id || '—'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <span className="font-bold text-slate-900 block mb-1">Scenario Parameters:</span>
              <p>{customResponse ? customPrompt : selectedScenario?.query || 'No live scenario data available'}</p>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-900 block">Keleme Strategic Analysis:</span>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {customResponse || selectedScenario?.analysis || 'Awaiting live scenario data.'}
              </p>
            </div>

            {!customResponse && (
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100 space-y-1 text-xs">
                <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span>Projected Fiscal Impact:</span>
                </span>
                <p className="text-emerald-800 leading-relaxed">{selectedScenario?.financialImpact || '—'}</p>
              </div>
            )}
          </Card>

          {/* Custom Query Box */}
          <Card className="p-5 bg-white border-stitch-border">
            <form onSubmit={handleCustomSubmit} className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-stitch-gold-700" />
                <label className="text-xs font-bold text-slate-800">
                  Ask Keleme for Strategic Planning or Governance Guidance:
                </label>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. Model the enrollment impact of expanding scholarship quotas to 15%..."
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  className="flex-1 px-3.5 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-600 font-bold text-xs flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Simulate</span>
                </button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
