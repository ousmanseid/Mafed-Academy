'use client';

import React from 'react';
import Link from 'next/link';
import { GraduationCap, ArrowRight, Users, Award, ShieldCheck } from 'lucide-react';

export const AlumniSpotlightSection: React.FC = () => {
  return (
    <section id="alumni" className="py-16 sm:py-20 bg-white border-t border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative rounded-3xl overflow-hidden bg-[#08291F] text-white p-8 sm:p-12 lg:p-16 shadow-xl">
          {/* Subtle Background Glow & Pattern */}
          <div
            className="absolute inset-0 bg-cover bg-center opacity-15 mix-blend-overlay"
            style={{ backgroundImage: "url('/images/hero-full.jpg')" }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#061E17] via-[#08291F]/95 to-[#08291F]/80" />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left Content */}
            <div className="lg:col-span-8 space-y-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 text-[#E5A83B] text-xs font-bold uppercase tracking-[0.2em] border border-white/10">
                <GraduationCap className="w-4 h-4 text-[#E5A83B]" />
                <span>Alumni Community</span>
              </div>

              <h2 className="text-2xl sm:text-4xl font-serif font-black tracking-tight text-white leading-snug">
                Once a Mafed Student, <br />
                <span className="italic font-normal text-[#E5A83B] font-serif">
                  Always Part of Our Community.
                </span>
              </h2>

              <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed max-w-2xl font-normal">
                Our graduates lead with ethical character in medicine, technology, corporate law, and public service. Reconnect with classmates, attend alumni reunions, or mentor the next generation of Mafed scholars.
              </p>

              <div className="pt-3 flex flex-wrap items-center gap-4">
                <Link
                  href="/alumni"
                  className="inline-flex items-center gap-2 bg-[#E5A83B] hover:bg-[#d99b26] text-[#0C3B2E] font-extrabold text-xs uppercase tracking-wider px-6 py-3.5 rounded-full transition-all shadow-md hover:scale-[1.02]"
                >
                  <span>Explore Alumni Directory</span>
                  <ArrowRight className="w-4 h-4 text-[#0C3B2E]" />
                </Link>

                <Link
                  href="/alumni#register"
                  className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-full backdrop-blur-sm transition-all"
                >
                  <span>Register as an Alumnus</span>
                </Link>
              </div>
            </div>

            {/* Right Quick Metrics */}
            <div className="lg:col-span-4 grid grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/10 text-center space-y-1">
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#E5A83B] block">
                  10+
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                  Graduating Classes
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/10 text-center space-y-1">
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#E5A83B] block">
                  500+
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                  Alumni Network
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/10 text-center space-y-1">
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#E5A83B] block">
                  100%
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                  Verified Heritage
                </span>
              </div>

              <div className="p-5 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/10 text-center space-y-1">
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#E5A83B] block">
                  Global
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                  Career Pathways
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
