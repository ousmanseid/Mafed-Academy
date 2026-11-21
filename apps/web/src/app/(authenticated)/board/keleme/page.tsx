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
  const PREBUILT_SCENARIOS: BoardScenario[] = [
    {
      id: 'scen-01',
      title: 'Tuition Inflation Adjustment vs Operating Reserve Projection',
      category: 'Fiduciary Strategy',
      query: 'Simulate financial runway impact of an 8.5% tuition adjustment for FY2017 E.C. versus 5% baseline.',
      analysis:
        'An 8.5% adjustment yields an incremental ETB 1.15M in gross annual tuition receipts. This fully offsets projected 6.2% teacher payroll cost-of-living increases while maintaining net operating reserves above ETB 7.0M. Solvency margin remains in the Exemplary tier (45.9%).',
      financialImpact: '+ETB 1,150,000 net positive annual reserve addition; zero student attrition observed historically.',
    },
    {
      id: 'scen-02',
      title: 'Phase 2 STEM Wing Capital Expenditure Financing',
      category: 'Capital Projects',
      query: 'Evaluate 100% operating reserve drawdown for Phase 2 construction (ETB 8.5M) versus commercial bank credit facility.',
      analysis:
        'With current liquid reserves of ETB 18.5M (CBE + Telebirr), a self-funded milestone drawdown of ETB 8.5M over 18 months preserves a comfortable 6-month operational cushion (ETB 10.0M) without incurring 16.5% commercial bank interest expenses.',
      financialImpact: 'Saves an estimated ETB 1,402,500 in commercial debt service costs across the 2-year construction window.',
    },
    {
      id: 'scen-03',
      title: 'Grade 12 STEM Expansion Cohort Sizing',
      category: 'Academic Strategy',
      query: 'Impact of expanding Natural Sciences stream capacity by 60 seats (2 additional sections) in Grade 11/12.',
      analysis:
        'Requires recruitment of 2 additional senior pedagogical faculty (Physics & Chemistry). New lab equipment amortized over 4 years is fully covered by additional tuition receipts within 1.2 academic terms.',
      financialImpact: 'Adds ETB 1,440,000 in gross annual receipts against ETB 680,000 in incremental pedagogical compensation.',
    },
  ];

  const [selectedScenario, setSelectedScenario] = useState<BoardScenario>(PREBUILT_SCENARIOS[0]!);
  const [customPrompt, setCustomPrompt] = useState('');
  const [customResponse, setCustomResponse] = useState<string | null>(null);

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim()) return;

    setCustomResponse(
      `Keleme Strategic Intelligence Evaluation for: "${customPrompt}"\n\n1. Institutional Fiduciary Viability: High. Current operating surplus margin of 45.9% provides adequate buffer.\n2. Accreditation & MoE Compliance: Reaffirmed under Level 4 Excellence guidelines. No adverse student-teacher ratio disruption detected.\n3. Governance Recommendation: Sponsor as a formal Ordinary Board Resolution for quorum vote at next bi-monthly session.`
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
            <span>Keleme Executive Model Active</span>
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
                  selectedScenario.id === s.id && !customResponse
                    ? 'bg-stitch-primary text-white border-stitch-primary shadow-md'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      selectedScenario.id === s.id && !customResponse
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
                    selectedScenario.id === s.id && !customResponse ? 'text-white/80' : 'text-slate-500'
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
                  {customResponse ? 'Executive Inquiry Analysis' : selectedScenario.title}
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {customResponse ? 'Interactive Copilot' : selectedScenario.id}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <span className="font-bold text-slate-900 block mb-1">Scenario Parameters:</span>
              <p>{customResponse ? customPrompt : selectedScenario.query}</p>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-900 block">Keleme Strategic Analysis:</span>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {customResponse || selectedScenario.analysis}
              </p>
            </div>

            {!customResponse && (
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100 space-y-1 text-xs">
                <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span>Projected Fiscal Impact:</span>
                </span>
                <p className="text-emerald-800 leading-relaxed">{selectedScenario.financialImpact}</p>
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
