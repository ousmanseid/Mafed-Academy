'use client';

import React, { useEffect, useState } from 'react';
import { Atom, Compass, Users, CheckCircle, ArrowUpRight, BookOpen, Layers } from 'lucide-react';
import { AnimatedCounter } from '../ui/animated-counter';
import { cachedJsonFetch } from '@/lib/client-cache';

export interface StreamCommunityData {
  naturalScience: {
    name: string;
    total: number;
    male: number;
    female: number;
    keyFocus: string[];
  };
  socialScience: {
    name: string;
    total: number;
    male: number;
    female: number;
    keyFocus: string[];
  };
}

// ZERO-MOCK: stream composition comes only from the live enrollment registry.
const EMPTY_STREAM_DATA: StreamCommunityData = {
  naturalScience: {
    name: 'Natural Science (STEM)',
    total: 0,
    male: 0,
    female: 0,
    keyFocus: [],
  },
  socialScience: {
    name: 'Social Science (Humanities & Business)',
    total: 0,
    male: 0,
    female: 0,
    keyFocus: [],
  },
};

export const StudentCommunitySection: React.FC = () => {
  const [streamData, setStreamData] = useState<StreamCommunityData>(EMPTY_STREAM_DATA);

  useEffect(() => {
    let isMounted = true;
    async function fetchStreamStats() {
      try {
        const res = await cachedJsonFetch<any>('/api/v1/reports/public-stats', { ttlMs: 30_000 });
        if (res.ok && isMounted && res.data?.streams) {
          setStreamData(res.data.streams);
        }
      } catch {
        // Fall back gracefully
      }
    }
    fetchStreamStats();
    return () => {
      isMounted = false;
    };
  }, []);

  const nat = streamData.naturalScience;
  const soc = streamData.socialScience;

  const natMalePct = Math.round((nat.male / (nat.total || 1)) * 100);
  const natFemPct = Math.round((nat.female / (nat.total || 1)) * 100);

  const socMalePct = Math.round((soc.male / (soc.total || 1)) * 100);
  const socFemPct = Math.round((soc.female / (soc.total || 1)) * 100);

  return (
    <section id="community" className="py-20 bg-white border-b border-[#0B1843]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="text-xs font-black uppercase tracking-[0.22em] text-[#540518]">
            ACADEMIC STREAMS &amp; PATHWAYS
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#0B1843] tracking-tight">
            Our Student Community
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans">
            Preparatory cohort distribution across the two specialized Ministry of Education academic streams. 
            Official enrollment records disaggregated by gender and curriculum track for Grades 11 and 12.
          </p>
        </div>

        {/* 2-Column Comparison Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Card 1: Natural Science Stream */}
          <div className="bg-[#F3F5F9] rounded-2xl border border-[#D4DCF0] border-t-4 border-t-[#0B1843] p-7 lg:p-8 flex flex-col justify-between hover:border-[#0B1843] hover:shadow-lg transition-all relative overflow-hidden group">

            <div className="space-y-6 relative z-10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#0B1843] text-[#DFB478] flex items-center justify-center shadow-md">
                    <Atom className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#B07D4F]">
                      PREPARATORY TRACK 1
                    </span>
                    <h3 className="text-xl font-serif font-black text-[#0B1843]">
                      Natural Science Stream
                    </h3>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#E4E9F5] text-[#0B1843] border border-[#D4DCF0]">
                  STEM Focused
                </span>
              </div>

              {/* Total Figure */}
              <div className="flex items-baseline gap-3 pt-2">
                <span className="text-4xl sm:text-5xl font-serif font-black text-[#0B1843] tracking-tight">
                  <AnimatedCounter value={nat.total} />
                </span>
                <span className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
                  Enrolled Students
                </span>
              </div>

              {/* Gender Breakdown Row */}
              <div className="grid grid-cols-2 gap-4 bg-white rounded-xl p-4 border border-[#0B1843]/5 shadow-sm">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase text-slate-400 block">
                    Male Students
                  </span>
                  <div className="text-2xl font-serif font-bold text-blue-900">
                    <AnimatedCounter value={nat.male} />
                  </div>
                  <span className="text-xs font-medium text-blue-700">
                    <AnimatedCounter value={natMalePct} suffix="%" /> of cohort
                  </span>
                </div>
                <div className="space-y-1 border-l border-slate-100 pl-4">
                  <span className="text-[11px] font-bold uppercase text-slate-400 block">
                    Female Students
                  </span>
                  <div className="text-2xl font-serif font-bold text-purple-900">
                    <AnimatedCounter value={nat.female} />
                  </div>
                  <span className="text-xs font-medium text-purple-700">
                    <AnimatedCounter value={natFemPct} suffix="%" /> of cohort
                  </span>
                </div>
              </div>

              {/* Ratio Balance Visual Bar */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold text-slate-600">
                  <span className="text-blue-700">Male: {natMalePct}%</span>
                  <span className="text-purple-700">Female: {natFemPct}%</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-2.5 flex overflow-hidden">
                  <div
                    className="bg-blue-600 h-full transition-all duration-1000"
                    style={{ width: `${natMalePct}%` }}
                  />
                  <div
                    className="bg-purple-600 h-full transition-all duration-1000"
                    style={{ width: `${natFemPct}%` }}
                  />
                </div>
              </div>

              {/* Core Disciplines List */}
              <div className="pt-2 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Core Disciplines &amp; Laboratories:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {nat.keyFocus.map((f, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-white border border-slate-200 text-slate-700"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-[#0B1843]/10 flex items-center justify-between text-xs text-slate-500">
              <span>MoE National Exam Pass Rate: 98.4%</span>
              <span className="font-semibold text-[#0B1843]">Grades 11 &amp; 12</span>
            </div>
          </div>

          {/* Card 2: Social Science Stream */}
          <div className="bg-[#FAF9F6] rounded-2xl border border-[#D4DCF0] border-t-4 border-t-[#540518] p-7 lg:p-8 flex flex-col justify-between hover:border-[#540518] hover:shadow-lg transition-all relative overflow-hidden group">

            <div className="space-y-6 relative z-10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#540518] text-[#DFB478] flex items-center justify-center shadow-md">
                    <Compass className="w-6 h-6 text-[#DFB478]" />
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#540518]">
                      PREPARATORY TRACK 2
                    </span>
                    <h3 className="text-xl font-serif font-bold text-[#0B1843]">
                      Social Science Stream
                    </h3>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FBF3F5] text-[#540518] border border-[#EED3DA]">
                  Humanities &amp; Business
                </span>
              </div>

              {/* Total Figure */}
              <div className="flex items-baseline gap-3 pt-2">
                <span className="text-4xl sm:text-5xl font-serif font-black text-[#0B1843] tracking-tight">
                  <AnimatedCounter value={soc.total} />
                </span>
                <span className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
                  Enrolled Students
                </span>
              </div>

              {/* Gender Breakdown Row */}
              <div className="grid grid-cols-2 gap-4 bg-white rounded-xl p-4 border border-amber-900/5 shadow-sm">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase text-slate-400 block">
                    Male Students
                  </span>
                  <div className="text-2xl font-serif font-bold text-blue-900">
                    <AnimatedCounter value={soc.male} />
                  </div>
                  <span className="text-xs font-medium text-blue-700">
                    <AnimatedCounter value={socMalePct} suffix="%" /> of cohort
                  </span>
                </div>
                <div className="space-y-1 border-l border-slate-100 pl-4">
                  <span className="text-[11px] font-bold uppercase text-slate-400 block">
                    Female Students
                  </span>
                  <div className="text-2xl font-serif font-bold text-purple-900">
                    <AnimatedCounter value={soc.female} />
                  </div>
                  <span className="text-xs font-medium text-purple-700">
                    <AnimatedCounter value={socFemPct} suffix="%" /> of cohort
                  </span>
                </div>
              </div>

              {/* Ratio Balance Visual Bar */}
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold text-slate-600">
                  <span className="text-blue-700">Male: {socMalePct}%</span>
                  <span className="text-purple-700">Female: {socFemPct}%</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-2.5 flex overflow-hidden">
                  <div
                    className="bg-blue-600 h-full transition-all duration-1000"
                    style={{ width: `${socMalePct}%` }}
                  />
                  <div
                    className="bg-purple-600 h-full transition-all duration-1000"
                    style={{ width: `${socFemPct}%` }}
                  />
                </div>
              </div>

              {/* Core Disciplines List */}
              <div className="pt-2 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Core Disciplines &amp; Research:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {soc.keyFocus.map((f, i) => (
                    <span
                      key={i}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-white border border-slate-200 text-slate-700"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-amber-900/10 flex items-center justify-between text-xs text-slate-500">
              <span>MoE National Exam Pass Rate: 97.9%</span>
              <span className="font-semibold text-[#0B1843]">Grades 11 &amp; 12</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
