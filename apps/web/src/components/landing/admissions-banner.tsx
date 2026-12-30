'use client';

import React from 'react';
import Link from '@/components/ui/link';
import { GraduationCap, ArrowRight, Lock, Mail } from 'lucide-react';
import { useAdmissionStatus } from '@/lib/admissions';
import { SCHOOL_EMAIL, SCHOOL_EMAIL_MAILTO } from '@/lib/school-contact';

export const AdmissionsBanner: React.FC = () => {
  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  return (
    <section
      id="admissions-callout"
      className="relative overflow-hidden bg-gradient-to-r from-[#07102E] via-[#0B1843] to-[#540518]/90 text-white py-12 lg:py-14 border-t-4 border-[#540518] shadow-inner"
    >
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-6 lg:gap-10">
          {/* Left: Icon & Dynamic Headline */}
          <div className="flex items-center gap-5 text-center lg:text-left">
            <div className="w-16 h-16 rounded-xl bg-white/10 text-[#DFB478] flex items-center justify-center shrink-0 border border-[#DFB478]/35 shadow-lg">
              <GraduationCap className="w-9 h-9 stroke-[2.2]" />
            </div>
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-[0.22em] text-[#DFB478] mb-1">
                {isAdmissionOpen ? 'Admissions Open' : 'Admissions Notice'}
              </span>
              <h3 className="text-2xl sm:text-3xl font-serif font-bold text-white tracking-tight leading-tight">
                {isAdmissionOpen ? 'Student Admissions & Enrollment' : 'Admissions Registration Update'}
              </h3>
            </div>
          </div>

          {/* Center: Single Campus Note */}
          <div className="text-center lg:text-left max-w-lg">
            <p className="text-xs sm:text-sm text-slate-200/95 leading-relaxed font-sans">
              {isAdmissionOpen
                ? 'Registration is open for eligible scholars across Natural Science and Social Science streams at our Bole Bulbula, Addis Ababa campus.'
                : `The admissions registration window is currently closed by the Admissions Office. Official inquiries can be directed to ${SCHOOL_EMAIL}.`}
            </p>
          </div>

          {/* Right: Dynamic CTA or Closed Badge */}
          <div className="shrink-0">
            {isAdmissionOpen ? (
              <Link
                href="/admissions/apply"
                className="inline-flex items-center gap-2.5 bg-[#DFB478] hover:bg-[#caa065] text-[#0B1843] font-black text-xs uppercase tracking-[0.16em] px-8 py-4 rounded-lg transition-colors shadow-xl cursor-pointer"
              >
                <span>Apply Now</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </Link>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <div className="inline-flex items-center gap-2 bg-white/10 text-[#DFB478] border border-[#DFB478]/35 font-semibold text-xs px-5 py-3 rounded-lg select-none">
                  <Lock className="w-4 h-4 text-[#DFB478]" />
                  <span>Admissions Currently Closed</span>
                </div>
                <a
                  href={SCHOOL_EMAIL_MAILTO}
                  className="inline-flex items-center gap-1.5 text-xs text-white/90 hover:text-[#DFB478] underline font-medium"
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
