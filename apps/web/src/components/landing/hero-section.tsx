'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Monitor,
  Users,
  ArrowLeftRight,
  Heart,
  FlaskConical,
  Compass,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useAdmissionStatus } from '@/lib/admissions';

export interface HeroSectionProps {
  currentLang?: 'en' | 'am';
}

const HERO_SLIDES = [
  {
    id: 'library-cohort',
    image: '/images/hero-slide-1.jpg',
    position: 'bg-cover bg-center sm:bg-[center_30%]',
    badge: 'Excellence & Ethics in Addis Ababa',
    headlineLead: 'Discover Your Potential,',
    headlineAccent: 'Shape Your Future.',
    description:
      'At Mafed School, we inspire curiosity, build knowledge, and empower every student to achieve excellence in Addis Ababa.',
  },
  {
    id: 'campus-cohort',
    image: '/images/hero-slide-2.jpg',
    position: 'bg-cover bg-center sm:bg-[center_28%]',
    badge: 'Academic Rigor & Character Building',
    headlineLead: 'Empowering Education,',
    headlineAccent: 'Building Futures.',
    description:
      'At Mafed Academy, we nurture young minds with strong ethical values, modern digital learning, and boundless opportunities in Addis Ababa.',
  },
];

export const HeroSection: React.FC<HeroSectionProps> = ({ currentLang = 'en' }) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  // Auto-shift between slides in an attractive cinematic transition every 4.5 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  const handlePrev = () => {
    setActiveSlide((prev) => (prev === 0 ? HERO_SLIDES.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  };

  const currentSlide = HERO_SLIDES[activeSlide] ?? HERO_SLIDES[0];

  return (
    <div className="relative w-full bg-slate-900 pb-16 sm:pb-20">
      {/* 1. HERO BACKGROUND BANNER (Cinematic 4.5s Slide Transition with Faded Emerald Overlay) */}
      <section className="relative min-h-[520px] sm:min-h-[580px] lg:min-h-[640px] w-full flex items-center overflow-hidden">
        {/* Stacked Slide Layers with Ken Burns Smooth Ambient Crossfade */}
        {HERO_SLIDES.map((slide, index) => {
          const isActive = activeSlide === index;
          return (
            <div
              key={slide.id}
              className={`absolute inset-0 ${slide.position} bg-no-repeat transition-all duration-1000 ease-in-out ${
                isActive
                  ? 'opacity-100 scale-100 z-0'
                  : 'opacity-0 scale-105 z-0 pointer-events-none'
              }`}
              style={{
                backgroundImage: `url('${slide.image}')`,
              }}
              aria-hidden={!isActive}
            />
          );
        })}

        {/* Faded Emerald Gradient: gentle on the left to show all students clearly, fading across center and right */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#06241C]/80 via-[#0C3B2E]/45 via-35% via-transparent to-black/25 z-[1] pointer-events-none" />
        {/* Vertical Ambient Vignette for smooth contrast with navbar and floating pillar card */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-black/30 z-[1] pointer-events-none" />

        {/* Carousel Arrow Left */}
        <button
          type="button"
          onClick={handlePrev}
          className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/25 hover:bg-black/50 border border-white/20 text-white flex items-center justify-center transition-colors backdrop-blur-sm shadow-md cursor-pointer"
          aria-label="Previous slide"
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>

        {/* Carousel Arrow Right */}
        <button
          type="button"
          onClick={handleNext}
          className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/25 hover:bg-black/50 border border-white/20 text-white flex items-center justify-center transition-colors backdrop-blur-sm shadow-md cursor-pointer"
          aria-label="Next slide"
        >
          <ChevronRight className="w-5 h-5 text-white" />
        </button>

        {/* Hero Content Left */}
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 lg:py-20 w-full z-10">
          <div className="max-w-2xl space-y-5 sm:space-y-6">
            {/* Institutional Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0C3B2E]/70 border border-white/20 text-[#E5A93C] text-xs font-semibold backdrop-blur-md shadow-md transition-all duration-700">
              <span className="w-2 h-2 rounded-full bg-[#E5A93C] animate-pulse" />
              <span>{currentSlide.badge}</span>
            </div>

            {/* Multi-line Headline with High-Legibility Shadows */}
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[56px] font-black text-white tracking-tight leading-[1.12] drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)] transition-all duration-700">
              {currentSlide.headlineLead} <br />
              <span className="italic font-normal text-[#E5A93C] font-serif drop-shadow-[0_2px_10px_rgba(229,169,60,0.35)]">
                {currentSlide.headlineAccent}
              </span>
            </h1>

            {/* Subtitle Paragraph */}
            <p className="text-sm sm:text-base text-slate-100 max-w-xl font-normal leading-relaxed drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)] font-sans transition-all duration-700">
              {currentSlide.description}
            </p>

            {/* Two Action Buttons side-by-side */}
            <div className="pt-2 flex flex-wrap items-center gap-3 sm:gap-4">
              {/* Button 1: Solid Gold Pill (Apply Now controlled by admission status) */}
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center gap-2 bg-[#E5A93C] hover:bg-[#d99b26] text-[#0C3B2E] font-extrabold text-xs uppercase tracking-wider px-7 py-3.5 rounded-full transition-all shadow-xl shadow-amber-500/20 hover:scale-[1.02]"
                >
                  <span className="w-2 h-2 rounded-full bg-[#0C3B2E] animate-pulse" />
                  <span>Apply Now</span>
                  <ArrowRight className="w-4 h-4 text-[#0C3B2E]" />
                </Link>
              ) : (
                <div className="inline-flex items-center gap-2 bg-white/10 text-amber-200 border border-amber-300/40 font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-full backdrop-blur-sm select-none shadow-md">
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                  <span>Admissions Currently Closed</span>
                </div>
              )}

              {/* Button 2: Translucent Green Outline Pill (Explore Our School) */}
              <a
                href="#about"
                className="inline-flex items-center gap-2 bg-[#0C3B2E]/60 hover:bg-[#0C3B2E]/80 text-white font-extrabold text-xs uppercase tracking-wider px-6 py-3.5 rounded-full border border-white/30 backdrop-blur-sm transition-all hover:scale-[1.02] shadow-md"
              >
                <div className="w-4 h-4 rounded-full border border-white/40 flex items-center justify-center text-[#E5A93C]">
                  <Compass className="w-3 h-3 text-[#E5A93C]" />
                </div>
                <span>Explore Our School</span>
                <ChevronRight className="w-3.5 h-3.5 text-white/80" />
              </a>
            </div>
          </div>
        </div>

        {/* Carousel Dot Indicators at Bottom Center of Hero */}
        <div className="absolute bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              onClick={() => setActiveSlide(idx)}
              className={`h-2.5 rounded-full transition-all duration-500 shadow-md cursor-pointer ${
                activeSlide === idx
                  ? 'w-8 bg-[#E5A93C]'
                  : 'w-2.5 bg-white/50 hover:bg-white/80'
              }`}
              aria-label={`Go to slide ${idx + 1}`}
            />
          ))}
        </div>
      </section>

      {/* 2. FLOATING 5-PILLAR HIGHLIGHT CARD BAR (Exact Stitch Reference) */}
      <div className="relative -mt-10 sm:-mt-12 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-30">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-100 p-4 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 lg:gap-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            {/* Pillar 1: Smart Classrooms */}
            <div className="flex items-center gap-3.5 py-2 sm:py-0 px-2 lg:px-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                <Monitor className="w-5 h-5 text-[#0C3B2E]" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[#0C3B2E] font-sans">
                  Smart Classrooms
                </h4>
                <p className="text-[11px] text-slate-500 font-sans leading-tight mt-0.5">
                  Technology-enabled learning for all
                </p>
              </div>
            </div>

            {/* Pillar 2: Experienced Faculty */}
            <div className="flex items-center gap-3.5 py-2 sm:py-0 px-2 lg:px-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5 text-[#0C3B2E]" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[#0C3B2E] font-sans">
                  Experienced Faculty
                </h4>
                <p className="text-[11px] text-slate-500 font-sans leading-tight mt-0.5">
                  Qualified mentors who inspire
                </p>
              </div>
            </div>

            {/* Pillar 3: Safe Transport */}
            <div className="flex items-center gap-3.5 py-2 sm:py-0 px-2 lg:px-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-5 h-5 text-[#0C3B2E]" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[#0C3B2E] font-sans">
                  Safe Transport
                </h4>
                <p className="text-[11px] text-slate-500 font-sans leading-tight mt-0.5">
                  Monitored buses for secure travel
                </p>
              </div>
            </div>

            {/* Pillar 4: Holistic Growth */}
            <div className="flex items-center gap-3.5 py-2 sm:py-0 px-2 lg:px-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5 text-[#0C3B2E]" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[#0C3B2E] font-sans">
                  Holistic Growth
                </h4>
                <p className="text-[11px] text-slate-500 font-sans leading-tight mt-0.5">
                  Mind • Body • Character
                </p>
              </div>
            </div>

            {/* Pillar 5: Modern Labs */}
            <div className="flex items-center gap-3.5 py-2 sm:py-0 px-2 lg:px-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                <FlaskConical className="w-5 h-5 text-[#0C3B2E]" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-[#0C3B2E] font-sans">
                  Modern Labs
                </h4>
                <p className="text-[11px] text-slate-500 font-sans leading-tight mt-0.5">
                  Well-equipped for practical science
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
