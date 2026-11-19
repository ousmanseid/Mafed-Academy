'use client';

import React from 'react';
import Link from 'next/link';
import { GraduationCap, ArrowRight, Lock } from 'lucide-react';
import { useAdmissionStatus } from '@/lib/admissions';

export const AdmissionsBanner: React.FC = () => {
  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  return (
    <section id="admissions-callout" className="bg-[#0C3B2E] text-white py-10 lg:py-12 border-t-2 border-[#D99B26]/30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-6 lg:gap-8">
          {/* Left: Icon & Dynamic Headline */}
          <div className="flex items-center gap-4 text-center lg:text-left">
            <div className="w-14 h-14 rounded-xl bg-white/10 text-[#D99B26] flex items-center justify-center shrink-0 border border-white/15 shadow-inner">
              <GraduationCap className="w-8 h-8" />
            </div>
            <div>
              <span className="block text-sm sm:text-base italic font-serif text-[#D99B26]/90">
                {isAdmissionOpen ? 'Admissions Open for' : 'Admissions Currently Closed for'}
              </span>
              <h3 className="text-2xl sm:text-3xl font-serif font-black text-white tracking-tight leading-tight">
                Academic Year 2025–2026
              </h3>
            </div>
          </div>

          {/* Center: Dynamic Note */}
          <div className="text-center lg:text-left max-w-md">
            <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              {isAdmissionOpen
                ? 'Campus registration is active for eligible students in Addis Ababa across Natural Science and Social Science streams.'
                : 'The admissions registration window is currently closed by the Admissions Office. Inquiries can be directed to info@mafedschool.com.'}
            </p>
          </div>

          {/* Right: Dynamic CTA or Closed Badge */}
          <div className="shrink-0">
            {isAdmissionOpen ? (
              <Link
                href="/admissions/apply"
                className="inline-flex items-center gap-2 bg-[#D99B26] hover:bg-[#c6891e] text-[#0C3B2E] font-bold text-xs uppercase tracking-wider px-7 py-3.5 rounded-md transition-all shadow-lg hover:shadow-[#D99B26]/30 hover:scale-[1.02]"
              >
                <span>Apply Now</span>
                <ArrowRight className="w-4 h-4 text-[#0C3B2E]" />
              </Link>
            ) : (
              <div className="inline-flex items-center gap-2 bg-white/10 text-amber-200 border border-amber-300/40 font-semibold text-xs px-6 py-3.5 rounded-md select-none">
                <Lock className="w-4 h-4 text-amber-300" />
                <span>Admissions Currently Closed</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
