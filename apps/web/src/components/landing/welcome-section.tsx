'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Building2, CheckCircle2 } from 'lucide-react';

export const WelcomeSection: React.FC = () => {
  return (
    <section id="about" className="py-20 lg:py-28 bg-white overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Left Column: Campus Architecture Image with Badge */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-slate-100 group">
              {/* Campus Building Photo */}
              <div
                className="h-[380px] sm:h-[460px] w-full bg-cover bg-center transition-transform duration-700 group-hover:scale-105"
                style={{
                  backgroundImage: `url('https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1200&q=80')`,
                }}
              >
                {/* Gradient Bottom Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#061812]/90 via-[#0C3B2E]/20 to-transparent" />
              </div>

              {/* Bottom Left Infrastructure Badge */}
              <div className="absolute bottom-6 left-6 right-6 text-white z-10">
                <span className="block text-[11px] font-bold uppercase tracking-[0.22em] text-[#D99B26] mb-1">
                  Campus Infrastructure
                </span>
                <h3 className="text-xl sm:text-2xl font-serif font-bold text-white tracking-tight">
                  Modern Multi-Story Campus Facility
                </h3>
              </div>
            </div>
          </div>

          {/* Right Column: Welcome Narrative & Institutional Metrics */}
          <div className="lg:col-span-6 space-y-7">
            {/* Eyebrow */}
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D99B26]">
                Welcome To
              </span>
              <h2 className="mt-2 text-3xl sm:text-4xl lg:text-4xl font-serif font-black text-[#0C3B2E] tracking-tight leading-tight">
                Mafed School Management System
              </h2>
            </div>

            {/* Narrative Paragraph */}
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Mafed School is a premier educational institution dedicated to developing confident,
              compassionate, and responsible global citizens in Addis Ababa. We blend academic rigor
              with character building and technological prowess, creating an enduring foundation to prepare
              students for a successful future.
            </p>

            {/* 4 Key Institutional Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-100">
              {/* Stat 1 */}
              <div className="space-y-1">
                <div className="text-2xl sm:text-3xl font-black text-[#0C3B2E] font-serif">
                  MoE
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  National Accredited
                </div>
              </div>

              {/* Stat 2 */}
              <div className="space-y-1 sm:border-l sm:border-slate-100 sm:pl-4">
                <div className="text-2xl sm:text-3xl font-black text-[#0C3B2E] font-serif">
                  1:20
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Teacher Ratio
                </div>
              </div>

              {/* Stat 3 */}
              <div className="space-y-1 sm:border-l sm:border-slate-100 sm:pl-4">
                <div className="text-2xl sm:text-3xl font-black text-[#0C3B2E] font-serif">
                  20+
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Years of Excellence
                </div>
              </div>

              {/* Stat 4 */}
              <div className="space-y-1 sm:border-l sm:border-slate-100 sm:pl-4">
                <div className="text-2xl sm:text-3xl font-black text-[#0C3B2E] font-serif">
                  100%
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Commitment
                </div>
              </div>
            </div>

            {/* CTA Button */}
            <div className="pt-2">
              <a
                href="#academics"
                className="inline-flex items-center gap-2.5 bg-[#0C3B2E] hover:bg-[#08261E] text-white font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-md transition-all shadow-md hover:scale-[1.02]"
              >
                <span>Read More About Us</span>
                <ArrowRight className="w-4 h-4 text-[#D99B26]" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
