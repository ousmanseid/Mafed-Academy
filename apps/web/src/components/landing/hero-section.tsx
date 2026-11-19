'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  Play,
  Monitor,
  GraduationCap,
  Bus,
  HeartHandshake,
  FlaskConical,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useAdmissionStatus } from '@/lib/admissions';

export interface HeroSectionProps {
  currentLang?: 'en' | 'am';
}

export const HeroSection: React.FC<HeroSectionProps> = ({ currentLang = 'en' }) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  return (
    <div className="relative w-full bg-slate-900 pb-20 sm:pb-24">
      {/* 1. HERO BACKGROUND BANNER (Exact Uploaded Stitch Design Assets) */}
      <section className="relative min-h-[580px] sm:min-h-[640px] lg:min-h-[700px] w-full flex items-center overflow-hidden">
        {/* Exact Stitch Uploaded Background Image */}
        <div
          className="absolute inset-0 bg-cover bg-right lg:bg-center bg-no-repeat transition-transform duration-700 scale-105"
          style={{
            backgroundImage: `url('/images/hero-full.jpg')`,
          }}
        >
          {/* Authentic Warm Overlay Matching Stitch Reference */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#061B14]/95 via-[#0C3B2E]/75 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#061B14] via-transparent to-black/30" />
        </div>

        {/* Hero Content Left */}
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 w-full z-10">
          <div className="max-w-2xl space-y-6">
            {/* Multi-line Headline */}
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight leading-[1.12]">
              Empowering <br />
              Education, <br />
              <span className="italic font-normal text-[#E5A93C] font-serif">
                Building Futures
              </span>
            </h1>

            {/* Subtitle Paragraph */}
            <p className="text-sm sm:text-base text-slate-100 max-w-xl font-normal leading-relaxed text-slate-200/90 drop-shadow-sm">
              Empowering minds and shaping tomorrow with our comprehensive education system.
              Explore a world of opportunities from secondary education to university preparation in Addis Ababa.
            </p>

            {/* Dynamic Action Buttons based on Admission Status */}
            <div className="pt-2 flex flex-wrap items-center gap-4">
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center gap-2 bg-[#D99B26] hover:bg-[#c6891e] text-[#0C3B2E] font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-md transition-all shadow-lg hover:shadow-[#D99B26]/30 hover:scale-[1.02]"
                >
                  <span>Admission Open</span>
                  <ChevronDown className="w-4 h-4 text-[#0C3B2E]" />
                </Link>
              ) : (
                <div className="inline-flex items-center gap-2 bg-white/10 text-amber-200 border border-amber-300/40 font-semibold text-xs px-5 py-3.5 rounded-md backdrop-blur-sm select-none">
                  <Lock className="w-4 h-4 text-amber-300" />
                  <span>Admissions Currently Closed</span>
                </div>
              )}

              <a
                href="#about"
                className="inline-flex items-center gap-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-md border border-white/40 backdrop-blur-sm transition-all hover:scale-[1.02]"
              >
                <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">
                  <Play className="w-2.5 h-2.5 fill-white text-white ml-0.5" />
                </div>
                <span>Virtual Tour</span>
              </a>
            </div>
          </div>
        </div>

        {/* Carousel Pagination Dots */}
        <div className="absolute bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 z-20 flex items-center space-x-2">
          {[0, 1, 2, 3].map((dot) => (
            <button
              key={dot}
              type="button"
              onClick={() => setActiveSlide(dot)}
              className={`h-2 rounded-full transition-all ${activeSlide === dot ? 'w-6 bg-[#D99B26]' : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
              aria-label={`Slide ${dot + 1}`}
            />
          ))}
        </div>
      </section>

      {/* 2. FLOATING HIGHLIGHT 5-FEATURE BAR (Overlaps Hero Bottom) */}
      <div className="relative -mt-10 sm:-mt-14 z-30 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white rounded-xl shadow-2xl border border-slate-100 p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
          {/* 1. Smart Classrooms */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 tracking-tight">Smart Classrooms</h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                With interactive digital learning aids
              </p>
            </div>
          </div>

          {/* 2. Experienced Faculty */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 tracking-tight">Experienced Faculty</h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                Qualified educators &amp; mentorship
              </p>
            </div>
          </div>

          {/* 3. Safe Transport */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 tracking-tight">Safe Transport</h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                GPS-tracked bus fleet coverage
              </p>
            </div>
          </div>

          {/* 4. Holistic Growth */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 tracking-tight">Holistic Growth</h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                Mind, body &amp; character values
              </p>
            </div>
          </div>

          {/* 5. Modern Labs */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 tracking-tight">Modern Labs</h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                Full experimental STEM facilities
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
