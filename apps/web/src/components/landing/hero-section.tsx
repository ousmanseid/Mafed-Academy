'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Image from 'next/image';
import Link from '@/components/ui/link';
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
import { TypewriterHeadline } from './typewriter-headline';

export interface HeroSectionProps {
  currentLang?: 'en' | 'am';
}

const HERO_SLIDES = [
  {
    id: 'empowering-education',
    image: '/images/hero-slide-2.jpg',
    position: 'object-top sm:object-[center_20%]',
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
    position: 'object-center sm:object-[center_30%]',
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

  // The slide moves on when its headline finishes a typing cycle (type, hold, clear). Visitors who prefer
  // reduced motion get a static headline, and the slides then rotate on a plain timer instead.
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  useEffect(() => {
    if (!reducedMotion) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [reducedMotion]);
  // The first picture is all a visitor needs to see the page; the others follow once everything else has loaded.
  const [loadAll, setLoadAll] = useState(false);
  useEffect(() => {
    const start = () => setLoadAll(true);
    if (document.readyState === 'complete') {
      const timer = setTimeout(start, 1500);
      return () => clearTimeout(timer);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onLoad = () => {
      timer = setTimeout(start, 1500);
    };
    window.addEventListener('load', onLoad, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('load', onLoad);
    };
  }, []);
  // Only the headline the page opens with is complete at once. After the first change every headline is typed.
  const [hasMoved, setHasMoved] = useState(false);
  useEffect(() => {
    if (activeSlide !== 0) setHasMoved(true);
  }, [activeSlide]);
  const advanceSlide = useCallback(() => setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length), []);

  const handlePrev = () => {
    setActiveSlide((prev) => (prev === 0 ? HERO_SLIDES.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  };

  const currentSlide = HERO_SLIDES[activeSlide] || HERO_SLIDES[0]!;

  const line1 = currentLang === 'am' ? currentSlide?.headlineLine1Am : currentSlide?.headlineLine1;
  const line2 = currentLang === 'am' ? currentSlide?.headlineLine2Am : currentSlide?.headlineLine2;
  const accent = currentLang === 'am' ? currentSlide?.headlineAccentAm : currentSlide?.headlineAccent;
  const desc = currentLang === 'am' ? currentSlide?.descriptionAm : currentSlide?.description;
  const headlineLines = useMemo(
    () => [
      { text: line1 ?? '' },
      { text: line2 ?? '' },
      { text: accent ?? '', className: 'font-serif font-bold text-[#DFB478]' },
    ],
    [line1, line2, accent],
  );

  return (
    <div className="relative w-full bg-[#FAF9F6]">
      {/* 1. HERO BANNER WITH ARCHITECTURAL SCRIM & SMOOTH SLIDE TRANSITION */}
      <section className="relative min-h-[520px] sm:min-h-[580px] lg:min-h-[620px] w-full flex items-center overflow-hidden bg-[#07102E]">
        {/* Stacked Slide Layers */}
        {HERO_SLIDES.map((slide, index) => {
          const isActive = activeSlide === index;
          return (
            <div
              key={slide.id}
              className={`absolute inset-0 transition-[opacity,transform] duration-1000 ease-out ${
                isActive
                  ? 'opacity-100 scale-100 z-0'
                  : 'opacity-0 scale-105 z-0 pointer-events-none'
              }`}
              aria-hidden={!isActive}
            >
              {(index === 0 || loadAll || isActive) && (
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  sizes="100vw"
                  priority={index === 0}
                  loading={index === 0 ? undefined : 'eager'}
                  className={`object-cover ${slide.position}`}
                />
              )}
            </div>
          );
        })}

        {/* Crest Navy Directional Scrim for Crisp Editorial Contrast */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#07102E]/90 via-[#0B1843]/55 via-45% to-black/25 z-[1] pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#07102E]/80 via-transparent to-black/25 z-[1] pointer-events-none" />

        {/* Carousel Arrow Left Button */}
        <button
          type="button"
          onClick={handlePrev}
          className="absolute left-3 sm:left-6 bottom-12 sm:bottom-16 min-[1380px]:bottom-auto min-[1380px]:top-1/2 min-[1380px]:-translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#07102E]/65 hover:bg-[#540518] border border-white/25 text-white flex items-center justify-center transition-colors shadow-md cursor-pointer focus:outline-none"
          aria-label="Previous slide"
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>

        {/* Carousel Arrow Right Button */}
        <button
          type="button"
          onClick={handleNext}
          className="absolute right-3 sm:right-6 bottom-12 sm:bottom-16 min-[1380px]:bottom-auto min-[1380px]:top-1/2 min-[1380px]:-translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#07102E]/65 hover:bg-[#540518] border border-white/25 text-white flex items-center justify-center transition-colors shadow-md cursor-pointer focus:outline-none"
          aria-label="Next slide"
        >
          <ChevronRight className="w-5 h-5 text-white" />
        </button>

        {/* Hero Content Left: Clean Architectural Typography */}
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24 w-full z-10 pb-24 sm:pb-28">
          <div
            key={currentSlide.id}
            className="max-w-xl lg:max-w-2xl space-y-5 border-l-4 border-[#540518] pl-5 sm:pl-7 animate-in fade-in slide-in-from-bottom-1 duration-700"
          >
            {/* 3-Line Headline: Clean Merriweather Editorial Type */}
            <TypewriterHeadline
              lines={headlineLines}
              onCycleComplete={advanceSlide}
              firstHold={activeSlide === 0 && !hasMoved ? 6000 : undefined}
              className="font-serif text-4xl sm:text-5xl lg:text-[54px] font-bold text-white tracking-tight leading-[1.15] [text-shadow:0_2px_12px_rgba(0,0,0,0.65)] break-words"
            />

            {/* Subtitle Paragraph */}
            <p className="text-sm sm:text-base text-slate-100 max-w-xl font-normal leading-relaxed [text-shadow:0_1px_6px_rgba(0,0,0,0.85)] font-sans">
              {desc}
            </p>

            {/* Action Buttons Row */}
            <div className="pt-2 flex flex-wrap items-center gap-3 sm:gap-4">
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center gap-2.5 bg-[#DFB478] hover:bg-[#caa065] text-[#0B1843] font-bold text-xs sm:text-sm uppercase tracking-wider px-6 sm:px-7 py-3.5 rounded-lg transition-colors shadow-lg cursor-pointer"
                >
                  <span>{currentLang === 'am' ? 'አሁን ይመዝገቡ' : 'Apply for Admission'}</span>
                  <ArrowRight className="w-4 h-4 text-[#0B1843] stroke-[2.5]" />
                </Link>
              ) : (
                <div className="inline-flex items-center gap-2 bg-white/10 text-[#DFB478] border border-[#DFB478]/40 font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-lg select-none shadow-md">
                  <Lock className="w-3.5 h-3.5 text-[#DFB478]" />
                  <span>{currentLang === 'am' ? 'ምዝገባ ተዘግቷል' : 'Admissions Currently Closed'}</span>
                </div>
              )}

              <a
                href="#about"
                className="inline-flex items-center gap-2.5 bg-[#0B1843]/85 hover:bg-[#540518] text-white font-bold text-xs sm:text-sm uppercase tracking-wider px-6 sm:px-7 py-3.5 rounded-lg border border-white/25 transition-colors shadow-md cursor-pointer"
              >
                <Compass className="w-4 h-4 text-[#DFB478]" />
                <span>{currentLang === 'am' ? 'ማፌድን ይወቁ' : 'Explore Campus'}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Slide Indicator Bars */}
        <div className="absolute bottom-14 sm:bottom-[4.5rem] left-1/2 -translate-x-1/2 z-20 flex items-center gap-1">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              onClick={() => setActiveSlide(idx)}
              className="group/dot flex h-6 min-w-6 items-center justify-center cursor-pointer"
              aria-label={`Go to slide ${idx + 1}`}
              aria-current={activeSlide === idx ? 'true' : undefined}
            >
              <span
                className={`h-1.5 rounded-full transition-all duration-500 shadow-md ${
                  activeSlide === idx ? 'w-7 bg-[#DFB478]' : 'w-2.5 bg-white/40 group-hover/dot:bg-white/75'
                }`}
              />
            </button>
          ))}
        </div>
      </section>

      {/* 2. FLOATING 5-PILLAR ARCHITECTURAL STRIP */}
      <div className="relative -mt-10 sm:-mt-12 lg:-mt-14 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 z-30 pb-12 sm:pb-16">
        <div className="bg-white rounded-2xl shadow-xl shadow-slate-900/10 border border-[#D4DCF0] border-t-4 border-t-[#540518] p-4 sm:p-5 lg:p-6">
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
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-[#F2F4FA] text-[#0B1843] flex items-center justify-center shrink-0 border border-[#D4DCF0]">
                    <IconComp className="w-5 h-5 text-[#0B1843]" />
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-bold text-[#0B1843] font-sans tracking-tight">
                      {title}
                    </h2>
                    <p className="text-xs text-slate-600 font-sans leading-tight mt-0.5">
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
