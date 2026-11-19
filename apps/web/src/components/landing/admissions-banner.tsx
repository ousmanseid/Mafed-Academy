'use client';

import React from 'react';
import Link from 'next/link';
import { GraduationCap, ArrowRight } from 'lucide-react';

export const AdmissionsBanner: React.FC = () => {
  return (
    <section id="admissions-callout" className="bg-[#0C3B2E] text-white py-10 lg:py-12 border-t-2 border-[#D99B26]/30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-6 lg:gap-8">
          {/* Left: Icon & Headline */}
          <div className="flex items-center gap-4 text-center lg:text-left">
            <div className="w-14 h-14 rounded-xl bg-white/10 text-[#D99B26] flex items-center justify-center shrink-0 border border-white/15 shadow-inner">
              <GraduationCap className="w-8 h-8" />
            </div>
            <div>
              <span className="block text-sm sm:text-base italic font-serif text-[#D99B26]/90">
                Admissions Open for
              </span>
              <h3 className="text-2xl sm:text-3xl font-serif font-black text-white tracking-tight leading-tight">
                Academic Year 2025–2026
              </h3>
            </div>
          </div>

          {/* Center: Limited Seats Note */}
          <div className="text-center lg:text-left max-w-md">
            <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              Limited seats available for eligible applicants across Natural Science and Social Science
              streams. Secure your student&apos;s place today.
            </p>
          </div>

          {/* Right: Enquire / Apply Now Button */}
          <div className="shrink-0">
            <Link
              href="/admissions/apply"
              className="inline-flex items-center gap-2 bg-[#D99B26] hover:bg-[#c6891e] text-[#0C3B2E] font-bold text-xs uppercase tracking-wider px-7 py-3.5 rounded-md transition-all shadow-lg hover:shadow-[#D99B26]/30 hover:scale-[1.02]"
            >
              <span>Enquire Now</span>
              <ArrowRight className="w-4 h-4 text-[#0C3B2E]" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};
