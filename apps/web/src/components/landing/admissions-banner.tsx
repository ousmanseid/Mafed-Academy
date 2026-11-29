'use client';

import React from 'react';
import Link from 'next/link';
import { GraduationCap, ArrowRight, Lock, Sparkles, Mail } from 'lucide-react';
import { useAdmissionStatus } from '@/lib/admissions';

export const AdmissionsBanner: React.FC = () => {
  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  return (
    <section id="admissions-callout" className="relative overflow-hidden bg-gradient-to-r from-[#06241C] via-[#0B3A2C] to-[#0A4D39] text-white py-12 lg:py-14 border-t-2 border-[#D48B38]/40 shadow-inner">
      {/* Decorative ambient background blur */}
      <div className="absolute -top-12 -right-12 w-64 h-64 bg-[#D48B38]/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-12 -left-12 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-6 lg:gap-10">
          {/* Left: Icon & Dynamic Headline */}
          <div className="flex items-center gap-5 text-center lg:text-left">
            <div className="w-16 h-16 rounded-2xl bg-white/10 text-[#E5A83B] flex items-center justify-center shrink-0 border border-white/20 shadow-lg backdrop-blur-sm">
              <GraduationCap className="w-9 h-9 stroke-[2.2]" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-[11px] font-bold uppercase tracking-wider text-[#E5A83B] mb-1">
                <Sparkles className="w-3 h-3 text-[#E5A83B]" />
                <span>{isAdmissionOpen ? 'Admissions Open' : 'Admissions Notice'}</span>
              </div>
              <h3 className="text-2xl sm:text-3xl lg:text-4xl font-serif font-black text-white tracking-tight leading-tight">
                Academic Year 2025–2026
              </h3>
            </div>
          </div>

          {/* Center: Dynamic Note */}
          <div className="text-center lg:text-left max-w-lg">
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed font-sans">
              {isAdmissionOpen
                ? 'Campus registration is active for eligible scholars across Natural Science and Social Science streams at Bole Bulbula and Saris Adey Ababa campuses.'
                : 'The admissions registration window is currently closed by the Admissions Office. Official inquiries can be directed to mafedacademysupport@gmail.com.'}
            </p>
          </div>

          {/* Right: Dynamic CTA or Closed Badge */}
          <div className="shrink-0">
            {isAdmissionOpen ? (
              <Link
                href="/admissions/apply"
                className="inline-flex items-center gap-2.5 bg-[#E5A83B] hover:bg-[#d49629] text-[#0B3A2C] font-black text-xs uppercase tracking-[0.16em] px-8 py-4 rounded-xl transition-all shadow-xl hover:shadow-[#E5A83B]/25 hover:scale-[1.03] cursor-pointer"
              >
                <span>Apply Now</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </Link>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <div className="inline-flex items-center gap-2 bg-white/10 text-amber-200 border border-amber-300/30 font-semibold text-xs px-5 py-3 rounded-xl select-none backdrop-blur-xs">
                  <Lock className="w-4 h-4 text-amber-300" />
                  <span>Admissions Currently Closed</span>
                </div>
                <a
                  href="mailto:mafedacademysupport@gmail.com"
                  className="inline-flex items-center gap-1.5 text-xs text-white/80 hover:text-white underline font-medium"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Contact Admissions</span>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
