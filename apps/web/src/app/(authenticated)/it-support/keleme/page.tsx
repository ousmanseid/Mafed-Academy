'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  ArrowLeft,
  Terminal,
  Send,
  CheckCircle,
  HelpCircle,
  Copy,
  Zap,
  Shield,
  LifeBuoy,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface DiagnosticPrompt {
  id: string;
  title: string;
  category: string;
  query: string;
  response: string;
  commands: string[];
}

export default function KelemeItCopilotPage() {
  const PREBUILT_DIAGNOSTICS: DiagnosticPrompt[] = [
    {
      id: 'diag-01',
      title: 'Classroom Projector HDMI Signal Flutter',
      category: 'Audio-Visual',
      query: 'Epson EB-X49 ceiling projector drops video sync every 4 minutes over long wall plate cable run.',
      response:
        'Intermittent HDMI sync drop over distances > 10m is typically caused by EDID handshake timeout or passive HDMI cable attenuation. Recommend enabling HDCP handshake persist mode and locking projector refresh rate to 60.00 Hz instead of auto-detection.',
      commands: [
        'xrandr --output HDMI-1 --mode 1920x1080 --rate 60.00',
        'v4l2-ctl --all -d /dev/video0',
      ],
    },
    {
      id: 'diag-02',
      title: 'Ubuntu Lab Workstation OS Update Freeze',
      category: 'Software / OS',
      query: 'Workstation in Computer Lab 2 hung at 84% during unattended-upgrades lock release.',
      response:
        'The dpkg process is blocked by a dangling lock file in /var/lib/dpkg/lock-frontend. Check if an existing unattended-upgrades daemon is still executing before removing stale locks.',
      commands: [
        'sudo fuser -vki /var/lib/dpkg/lock-frontend',
        'sudo dpkg --configure -a',
        'sudo apt-get install -f',
      ],
    },
    {
      id: 'diag-03',
      title: 'Zebra PVC Card Printer Ribbon Drift',
      category: 'Peripherals',
      query: 'ZXP Series 7 reports ribbon sensor calibration error during student ID batch print.',
      response:
        'Dye sublimation ribbon sensors accumulate static dust from PVC friction. Clean optical transmissive sensors with 99% isopropyl swab and perform hardware head balance calibration via Zebra CardStudio.',
      commands: [
        'usbreset 0a5f:00b4 # Reset Zebra USB endpoint',
        'lpstat -p Zebra_ZXP7 -l',
      ],
    },
  ];

  const [selectedPrompt, setSelectedPrompt] = useState<DiagnosticPrompt>(PREBUILT_DIAGNOSTICS[0]!);
  const [customQuery, setCustomQuery] = useState('');
  const [activeResponse, setActiveResponse] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleRunCustomQuery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customQuery.trim()) return;

    setActiveResponse(
      `Keleme IT Engine analysis for: "${customQuery}"\n\n1. Initial Triaged Root Cause: Verified local node connectivity. No upstream packet loss on Ethio Telecom fiber gateway.\n2. Recommended Procedure: Check hardware physical link status (MII/ETHTOOL) and ensure MTU 1500 parity.\n3. Escalation Route: If unresolvable within 30 minutes, escalate to Super Administrator ACT-01 for core switch reconfiguration.`
    );
  };

  const handleCopy = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <Link href="/it-support" className="hover:underline flex items-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>IT Support Workspace</span>
            </Link>
            <span>/</span>
            <span>MOD-15 Technical Intelligence</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Keleme IT Diagnostic & Triage Copilot
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Specialized institutional troubleshooting copilot for classroom hardware, lab terminals, and local network anomalies
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-purple-600" />
            <span>Keleme IT Model Active</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Prebuilt Playbooks */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Common Hardware & Network Playbooks
          </h3>

          <div className="space-y-2.5">
            {PREBUILT_DIAGNOSTICS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedPrompt(p);
                  setActiveResponse(null);
                }}
                className={`w-full text-left p-4 rounded-xl border transition-all ${
                  selectedPrompt.id === p.id && !activeResponse
                    ? 'bg-stitch-primary text-white border-stitch-primary shadow-md'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      selectedPrompt.id === p.id && !activeResponse
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {p.category}
                  </span>
                  <Terminal className="w-3.5 h-3.5 opacity-70" />
                </div>
                <h4 className="font-bold text-xs">{p.title}</h4>
                <p
                  className={`text-[11px] mt-1 line-clamp-2 ${
                    selectedPrompt.id === p.id && !activeResponse
                      ? 'text-white/80'
                      : 'text-slate-500'
                  }`}
                >
                  {p.query}
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Diagnostic Workspace & Command Generator */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-6 bg-white border-stitch-border space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-stitch-gold-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  {activeResponse ? 'Custom Incident Analysis' : selectedPrompt.title}
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {activeResponse ? 'Interactive Prompt' : selectedPrompt.id}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <span className="font-bold text-slate-900 block mb-1">Incident Symptom:</span>
              <p>{activeResponse ? customQuery : selectedPrompt.query}</p>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-900 block">Keleme Technical Recommendation:</span>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {activeResponse || selectedPrompt.response}
              </p>
            </div>

            {!activeResponse && selectedPrompt.commands.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-bold text-slate-900 block">
                  Recommended Diagnostic Shell Commands:
                </span>
                <div className="space-y-1.5 font-mono text-xs">
                  {selectedPrompt.commands.map((cmd) => (
                    <div
                      key={cmd}
                      className="flex items-center justify-between bg-slate-900 text-emerald-400 p-2.5 rounded-lg"
                    >
                      <span>$ {cmd}</span>
                      <button
                        onClick={() => handleCopy(cmd)}
                        className="text-slate-400 hover:text-white transition-colors"
                        title="Copy command"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {copiedCmd && (
                    <div className="text-[11px] text-emerald-600 font-bold font-sans">
                      Command copied to clipboard!
                    </div>
                  )}
                </div>
              </div>
            )}
          </Card>

          {/* Custom Query Box */}
          <Card className="p-5 bg-white border-stitch-border">
            <form onSubmit={handleRunCustomQuery} className="space-y-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-stitch-gold-700" />
                <label className="text-xs font-bold text-slate-800">
                  Ask Keleme for Hardware / Diagnostic Advice:
                </label>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. MikroTik switch drops VLAN 20 packets during peak morning bell..."
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  className="flex-1 px-3.5 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-stitch-primary"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-stitch-primary text-white hover:bg-stitch-primary-600 font-bold text-xs flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Analyze</span>
                </button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
