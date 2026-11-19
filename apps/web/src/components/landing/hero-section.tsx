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
} from 'lucide-react';

export interface HeroSectionProps {
  currentLang?: 'en' | 'am';
}

export const HeroSection: React.FC<HeroSectionProps> = ({ currentLang = 'en' }) => {
  const [activeSlide, setActiveSlide] = useState(0);

  return (
    <div className="relative w-full bg-slate-900 pb-20 sm:pb-24">
      {/* 1. HERO BACKGROUND BANNER */}
      <section className="relative min-h-[580px] sm:min-h-[640px] lg:min-h-[700px] w-full flex items-center overflow-hidden">
        {/* Background Image with Classroom Students & Open Laptop */}
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-transform duration-700 scale-105"
          style={{
            backgroundImage: `url('https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=2000&q=80')`,
          }}
        >
          {/* Authentic Warm Overlay Matching Stitch Reference */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#061B14]/90 via-[#0C3B2E]/70 to-[#0C3B2E]/30" />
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

            {/* Action Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-4">
              <Link
                href="/admissions/apply"
                className="inline-flex items-center gap-2 bg-[#D99B26] hover:bg-[#c6891e] text-[#0C3B2E] font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-md transition-all shadow-lg hover:shadow-[#D99B26]/30 hover:scale-[1.02]"
              >
                <span>Admission Open</span>
                <ChevronDown className="w-4 h-4 text-[#0C3B2E]" />
              </Link>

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
              className={`h-2 rounded-full transition-all ${
                activeSlide === dot ? 'w-6 bg-[#D99B26]' : 'w-2 bg-white/40 hover:bg-white/70'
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
              <h4 className="text-xs font-bold text-slate-900 leading-tight">
                Smart Classrooms
              </h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                with digital aids &amp; e-learning tools
              </p>
            </div>
          </div>

          {/* 2. Experienced Faculty */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 leading-tight">
                Experienced Faculty
              </h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                Qualified &amp; dedicated educators
              </p>
            </div>
          </div>

          {/* 3. Safe Transport */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 leading-tight">
                Safe Transport
              </h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                GPS tracked fleet for student safety
              </p>
            </div>
          </div>

          {/* 4. Holistic Growth */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 leading-tight">
                Holistic Growth
              </h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                Sports, arts &amp; leadership skills
              </p>
            </div>
          </div>

          {/* 5. Modern Labs */}
          <div className="flex items-center gap-3.5 py-3 sm:py-0 px-2 sm:px-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 leading-tight">
                Modern Labs
              </h4>
              <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                Well equipped for practical learning
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
