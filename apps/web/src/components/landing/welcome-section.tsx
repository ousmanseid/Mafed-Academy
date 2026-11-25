'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Sparkles, Award, CheckCircle2, Compass } from 'lucide-react';
import { AnimatedCounter } from '../ui/animated-counter';

export const WelcomeSection: React.FC = () => {
  return (
    <section id="about" className="py-20 lg:py-28 bg-white overflow-hidden border-b border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          {/* Left Column: Campus Architecture Image with Elevated Institutional Badges */}
          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden shadow-2xl border border-slate-100 group bg-slate-900 h-[380px] sm:h-[440px] lg:h-[480px]">
              {/* Stitch Campus Building Photo */}
              <Image
                src="/images/campus-building.jpg"
                alt="Mafed Academy Modern Multi-Story Campus Facility in Addis Ababa"
                fill
                className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
                sizes="(max-width: 1024px) 100vw, 50vw"
                priority
              />
              {/* Cinematic Gradient Overlays */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/40 via-transparent to-transparent pointer-events-none" />

              {/* Top Floating Badge */}
              <div className="absolute top-5 left-5 z-10">
                <div className="px-3.5 py-1.5 rounded-full bg-black/40 backdrop-blur-md border border-white/20 text-white flex items-center gap-2 text-xs font-semibold shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-[#E5A83B] animate-pulse" />
                  <span>Bole Bulbula &amp; Saris Campuses</span>
                </div>
              </div>

              {/* Bottom Infrastructure Caption */}
              <div className="absolute bottom-6 left-6 right-6 text-white z-10 space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#D48B38] text-[10px] font-black uppercase tracking-[0.2em] text-[#0B3A2C]">
                  <span>CAMPUS INFRASTRUCTURE</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-serif font-black text-white tracking-tight drop-shadow-sm">
                  Modern Multi-Story Campus Facility
                </h3>
                <p className="text-xs text-slate-200/90 font-sans line-clamp-2">
                  Purpose-built academic complex featuring digital multimedia halls, advanced laboratories, and expansive student spaces.
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Welcome Narrative & Institutional Metrics */}
          <div className="lg:col-span-6 space-y-6">
            {/* Eyebrow & Title */}
            <div>
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-900/5 border border-emerald-900/10 text-[#0B3A2C] mb-3">
                <Sparkles className="w-3.5 h-3.5 text-[#D48B38]" />
                <span className="text-[11px] font-black uppercase tracking-[0.25em] text-[#D48B38]">
                  WELCOME TO MAFED ACADEMY
                </span>
              </div>
              <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif font-black text-[#0B3A2C] tracking-tight leading-tight">
                Developing Confident, Principled Global Citizens
              </h2>
            </div>

            {/* Narrative Paragraph */}
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans">
              Mafed Academy is a premier co-educational institution dedicated to inspiring curiosity, academic mastery, and compassionate leadership in Addis Ababa. We unite national curriculum rigor with innovative digital tools, character development, and personalized mentoring to prepare every scholar for a thriving future.
            </p>

            {/* Mission Quote Accent */}
            <div className="p-4 rounded-xl bg-slate-50 border-l-4 border-[#D48B38] text-xs sm:text-sm text-slate-700 italic font-serif">
              &ldquo;Rooted in moral excellence, elevated by rigorous scholarship, and empowered for the global stage.&rdquo;
            </div>

            {/* 4 Key Institutional Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 py-3">
              {/* Stat 1: MoE */}
              <div className="p-3.5 rounded-xl bg-[#F9FBFA] border border-slate-100 hover:border-emerald-200 transition-colors">
                <span className="block text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C]">
                  MoE
                </span>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mt-1">
                  National Accredited
                </span>
              </div>

              {/* Stat 2: 1:20 */}
              <div className="p-3.5 rounded-xl bg-[#F9FBFA] border border-slate-100 hover:border-emerald-200 transition-colors">
                <span className="block text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C]">
                  1:<AnimatedCounter value={20} format={false} />
                </span>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mt-1">
                  Teacher Ratio
                </span>
              </div>

              {/* Stat 3: 10+ */}
              <div className="p-3.5 rounded-xl bg-[#F9FBFA] border border-slate-100 hover:border-emerald-200 transition-colors">
                <span className="block text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C]">
                  <AnimatedCounter value={10} suffix="+" format={false} />
                </span>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mt-1">
                  Years of Excellence
                </span>
              </div>

              {/* Stat 4: 100% */}
              <div className="p-3.5 rounded-xl bg-[#F9FBFA] border border-slate-100 hover:border-emerald-200 transition-colors">
                <span className="block text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C]">
                  <AnimatedCounter value={100} suffix="%" format={false} />
                </span>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mt-1">
                  Commitment
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-4">
              <a
                href="#academics"
                className="inline-flex items-center gap-2 bg-[#0B3A2C] hover:bg-[#07241C] text-white font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-xl transition-all shadow-md hover:shadow-lg cursor-pointer"
              >
                <span>Read More About Us</span>
                <ArrowRight className="w-4 h-4 text-[#E5A83B]" />
              </a>

              <a
                href="#gallery"
                className="inline-flex items-center gap-2 border border-slate-200 hover:border-[#0B3A2C] text-slate-700 hover:text-[#0B3A2C] font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-xl transition-colors bg-white shadow-xs cursor-pointer"
              >
                <Compass className="w-4 h-4 text-[#D48B38]" />
                <span>Explore Campus Life</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
