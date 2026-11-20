'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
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
    id: 'empowering-education',
    image: '/images/hero-slide-2.jpg',
    position: 'bg-cover bg-center sm:bg-[center_28%]',
    headlineLine1: 'Empowering',
    headlineLine2: 'Education,',
    headlineAccent: 'Building Futures',
    description:
      'At Mafed Academy, we nurture young minds with strong ethical values, modern digital learning, and boundless opportunities in Addis Ababa.',
    headlineLine1Am: 'የተሟላ',
    headlineLine2Am: 'ትምህርት፣',
    headlineAccentAm: 'የነገ ተስፋ',
    descriptionAm:
      'በማፌድ አካዳሚ ጠንካራ ስነ-ምግባርን፣ ዘመናዊ ዲጂታል ትምህርትንና ብሩህ የወደፊት እድሎችን ለአዲስ አበባ ተማሪዎች እናዘጋጃለን።',
  },
  {
    id: 'discover-potential',
    image: '/images/hero-slide-1.jpg',
    position: 'bg-cover bg-center sm:bg-[center_30%]',
    headlineLine1: 'Discover Your',
    headlineLine2: 'Potential,',
    headlineAccent: 'Shape Your Future',
    description:
      'At Mafed School, we inspire curiosity, build knowledge, and empower every student to achieve excellence in Addis Ababa.',
    headlineLine1Am: 'ችሎታዎን',
    headlineLine2Am: 'ያሳድጉ፣',
    headlineAccentAm: 'የነገን ይገንቡ',
    descriptionAm:
      'በማፌድ ትምህርት ቤት የተማሪዎችን ተሰጥኦ በማዳበር እና እውቀትን በማስፋት የላቀ ውጤት እንዲያስመዘግቡ እናስችላለን።',
  },
  {
    id: 'academic-excellence',
    image: '/images/hero-slide-3.jpg',
    isPortrait: true,
    position: 'bg-contain bg-right',
    headlineLine1: 'Academic Rigor,',
    headlineLine2: 'Ethical Values,',
    headlineAccent: 'Lifelong Success',
    description:
      'Fostering intellectual growth, digital fluency, and moral integrity for future leaders in Ethiopia and beyond.',
    headlineLine1Am: 'የላቀ ጥራት፣',
    headlineLine2Am: 'ጠንካራ ስነ-ምግባር፣',
    headlineAccentAm: 'ዘላቂ ስኬት',
    descriptionAm:
      'ለወደፊት የኢትዮጵያ መሪዎች የአእምሮ እድገትን፣ የዲጂታል ክህሎትንና የሞራል ስነ-ምግባርን እናዳብራለን።',
  },
  {
    id: 'modern-facilities',
    image: '/images/hero-slide-1.jpg',
    position: 'bg-cover bg-center sm:bg-[center_30%]',
    headlineLine1: 'Modern Facilities,',
    headlineLine2: 'Dedicated Faculty,',
    headlineAccent: 'Inspiring Minds',
    description:
      'Equipping students with smart classrooms, advanced science labs, and comprehensive pastoral care for total development.',
    headlineLine1Am: 'ዘመናዊ ግብዓቶች፣',
    headlineLine2Am: 'ብቁ መምህራን፣',
    headlineAccentAm: 'ብሩህ አእምሮ',
    descriptionAm:
      'ተማሪዎችን በዘመናዊ ስማርት ክፍሎች፣ በሳይንስ ቤተ-ሙከራዎችና ሁሉን አቀፍ እንክብካቤ በማስታጠቅ ለውጤት እናበቃለን።',
  },
];

const HIGHLIGHT_PILLARS = [
  {
    icon: Monitor,
    titleEn: 'Smart Classrooms',
    descEn: 'Technology-enabled learning for all',
    titleAm: 'ስማርት ክፍሎች',
    descAm: 'በቴክኖሎጂ የታገዘ ዘመናዊ ትምህርት',
  },
  {
    icon: Users,
    titleEn: 'Experienced Faculty',
    descEn: 'Qualified mentors who inspire',
    titleAm: 'ብቁ መምህራን',
    descAm: 'ተማሪዎችን የሚያነሳሱ ልምድ ያላቸው መካሪዎች',
  },
  {
    icon: ArrowLeftRight,
    titleEn: 'Safe Transport',
    descEn: 'Monitored buses for secure travel',
    titleAm: 'አስተማማኝ ትራንስፖርት',
    descAm: 'ክትትል የሚደረግባቸው የተማሪዎች አውቶቡሶች',
  },
  {
    icon: Heart,
    titleEn: 'Holistic Growth',
    descEn: 'Mind • Body • Character',
    titleAm: 'ሁለንተናዊ እድገት',
    descAm: 'አእምሮ • አካል • ስነ-ምግባር',
  },
  {
    icon: FlaskConical,
    titleEn: 'Modern Labs',
    descEn: 'Well-equipped for practical science',
    titleAm: 'ዘመናዊ ላቦራቶሪዎች',
    descAm: 'ለተግባራዊ ሳይንስ ትምህርት የተሟሉ',
  },
];

export const HeroSection: React.FC<HeroSectionProps> = ({ currentLang = 'en' }) => {
  const [activeSlide, setActiveSlide] = useState(0);
  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  // Auto-shift between slides in a smooth cinematic transition every 3 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const handlePrev = () => {
    setActiveSlide((prev) => (prev === 0 ? HERO_SLIDES.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  };

  const currentSlide = HERO_SLIDES[activeSlide] ?? HERO_SLIDES[0];

  const line1 = currentLang === 'am' ? currentSlide.headlineLine1Am : currentSlide.headlineLine1;
  const line2 = currentLang === 'am' ? currentSlide.headlineLine2Am : currentSlide.headlineLine2;
  const accent = currentLang === 'am' ? currentSlide.headlineAccentAm : currentSlide.headlineAccent;
  const desc = currentLang === 'am' ? currentSlide.descriptionAm : currentSlide.description;

  return (
    <div className="relative w-full bg-[#FDFBF7]">
      {/* 1. HERO BANNER WITH CINEMATIC CAROUSEL & SOFT EMERALD OVERLAY */}
      <section className="relative min-h-[520px] sm:min-h-[580px] lg:min-h-[620px] w-full flex items-center overflow-hidden bg-slate-900">
        {/* Stacked Slide Layers with Ken Burns Smooth Ambient Crossfade */}
        {HERO_SLIDES.map((slide, index) => {
          const isActive = activeSlide === index;
          return (
            <div
              key={slide.id}
              className={`absolute inset-0 transition-all duration-1000 ease-out ${
                isActive
                  ? 'opacity-100 scale-100 z-0'
                  : 'opacity-0 scale-105 z-0 pointer-events-none'
              }`}
              aria-hidden={!isActive}
            >
              {slide.isPortrait ? (
                <div className="absolute inset-0 overflow-hidden">
                  {/* Atmospheric blurred ambient backdrop filling any widescreen space */}
                  <div
                    className="absolute inset-0 bg-cover bg-center filter blur-3xl opacity-40 scale-110"
                    style={{ backgroundImage: `url('${slide.image}')` }}
                  />
                  {/* Zoomed-out full portrait photograph on the right */}
                  <div
                    className="absolute inset-y-0 right-0 w-full sm:w-[68%] lg:w-[56%] xl:w-[50%] bg-contain bg-center sm:bg-right bg-no-repeat"
                    style={{ backgroundImage: `url('${slide.image}')` }}
                  />
                  {/* Gentle feathering gradient to keep text on the left pristine */}
                  <div className="absolute inset-0 bg-gradient-to-r from-[#06241C] via-[#06241C]/75 via-42% to-transparent pointer-events-none" />
                </div>
              ) : (
                <div
                  className={`absolute inset-0 ${slide.position} bg-no-repeat`}
                  style={{
                    backgroundImage: `url('${slide.image}')`,
                  }}
                />
              )}
            </div>
          );
        })}

        {/* Soft Emerald Gradient Overlay: Rich on the left for crisp typography, gentle across center to keep students natural */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#06241C]/85 via-[#0C3B2E]/45 via-40% to-black/20 z-[1] pointer-events-none" />
        {/* Subtle Vertical Vignette to ground the bottom edge */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-black/25 z-[1] pointer-events-none" />

        {/* Carousel Arrow Left Button */}
        <button
          type="button"
          onClick={handlePrev}
          className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/25 hover:bg-black/50 border border-white/20 text-white/90 hover:text-white flex items-center justify-center transition-all backdrop-blur-sm shadow-md cursor-pointer focus:outline-none"
          aria-label="Previous slide"
        >
          <ChevronLeft className="w-5 h-5 text-white/90" />
        </button>

        {/* Carousel Arrow Right Button */}
        <button
          type="button"
          onClick={handleNext}
          className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/25 hover:bg-black/50 border border-white/20 text-white/90 hover:text-white flex items-center justify-center transition-all backdrop-blur-sm shadow-md cursor-pointer focus:outline-none"
          aria-label="Next slide"
        >
          <ChevronRight className="w-5 h-5 text-white/90" />
        </button>

        {/* Hero Content Left: Aligned to Stitch Reference */}
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24 w-full z-10 pb-24 sm:pb-28">
          <div
            key={currentSlide.id}
            className="max-w-xl lg:max-w-2xl space-y-4 sm:space-y-5 animate-in fade-in slide-in-from-bottom-1 duration-700"
          >
            {/* 3-Line Headline: Pure Serif, Upright Gold Accent Line */}
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[56px] font-bold text-white tracking-tight leading-[1.14] drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)] transition-all duration-700">
              <span>{line1}</span>
              <br />
              <span>{line2}</span>
              <br />
              <span className="font-serif font-bold text-[#E5A93C] drop-shadow-[0_2px_12px_rgba(229,169,60,0.35)]">
                {accent}
              </span>
            </h1>

            {/* Subtitle Paragraph */}
            <p className="text-sm sm:text-base text-slate-100 max-w-xl font-normal leading-relaxed drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)] font-sans transition-all duration-700">
              {desc}
            </p>

            {/* Action Buttons Row */}
            <div className="pt-2 sm:pt-3 flex flex-wrap items-center gap-3 sm:gap-4">
              {/* Primary Button: Solid Gold Pill (Apply Now / Admission Open) */}
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center gap-2 bg-[#E5A93C] hover:bg-[#d99b26] text-[#0C3B2E] font-extrabold text-xs sm:text-sm uppercase tracking-wider px-6 sm:px-7 py-3 sm:py-3.5 rounded-full transition-all shadow-xl shadow-amber-500/20 hover:scale-[1.02] cursor-pointer"
                >
                  <span className="w-2 h-2 rounded-full bg-[#0C3B2E] animate-pulse" />
                  <span>{currentLang === 'am' ? 'አሁን ይመዝገቡ' : 'ADMISSION OPEN'}</span>
                  <ArrowRight className="w-4 h-4 text-[#0C3B2E] stroke-[2.5]" />
                </Link>
              ) : (
                <div className="inline-flex items-center gap-2 bg-white/10 text-amber-200 border border-amber-300/40 font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-full backdrop-blur-sm select-none shadow-md">
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                  <span>{currentLang === 'am' ? 'ምዝገባ ተዘግቷል' : 'ADMISSIONS CURRENTLY CLOSED'}</span>
                </div>
              )}

              {/* Secondary Button: Translucent Dark Green Pill (Explore Mafed) */}
              <a
                href="#about"
                className="inline-flex items-center gap-2.5 bg-[#0C3B2E]/60 hover:bg-[#0C3B2E]/80 text-white font-extrabold text-xs sm:text-sm uppercase tracking-wider px-6 sm:px-7 py-3 sm:py-3.5 rounded-full border border-white/30 backdrop-blur-sm transition-all hover:scale-[1.02] shadow-md cursor-pointer"
              >
                <div className="w-4 h-4 rounded-full border border-amber-400/60 flex items-center justify-center text-[#E5A93C]">
                  <Compass className="w-3 h-3 text-[#E5A93C]" />
                </div>
                <span>{currentLang === 'am' ? 'ማፌድን ይወቁ' : 'EXPLORE MAFED'}</span>
                <ChevronRight className="w-4 h-4 text-white/80" />
              </a>
            </div>
          </div>
        </div>

        {/* Carousel 4 Indicator Dots Centered at Bottom of Hero Banner */}
        <div className="absolute bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              onClick={() => setActiveSlide(idx)}
              className={`h-2 rounded-full transition-all duration-500 shadow-md cursor-pointer ${
                activeSlide === idx
                  ? 'w-6 bg-[#E5A93C]'
                  : 'w-2 bg-white/40 hover:bg-white/70'
              }`}
              aria-label={`Go to slide ${idx + 1}`}
            />
          ))}
        </div>
      </section>

      {/* 2. FLOATING 5-PILLAR HIGHLIGHT CARD BAR (Exact Stitch Reference Layout) */}
      <div className="relative -mt-10 sm:-mt-12 lg:-mt-14 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-30 pb-12 sm:pb-16">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-xl shadow-slate-900/10 border border-slate-100 p-4 sm:p-5 lg:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 lg:gap-0 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            {HIGHLIGHT_PILLARS.map((pillar, idx) => {
              const IconComp = pillar.icon;
              const title = currentLang === 'am' ? pillar.titleAm : pillar.titleEn;
              const descText = currentLang === 'am' ? pillar.descAm : pillar.descEn;
              return (
                <div
                  key={idx}
                  className="flex items-center gap-3.5 py-3 sm:py-2 px-2 lg:px-4"
                >
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0 border border-emerald-100/50">
                    <IconComp className="w-5 h-5 text-[#0C3B2E]" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0C3B2E] font-sans tracking-tight">
                      {title}
                    </h4>
                    <p className="text-[11px] text-slate-500 font-sans leading-tight mt-0.5">
                      {descText}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
