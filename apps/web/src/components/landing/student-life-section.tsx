'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Maximize2,
  X,
  Sparkles,
  Trophy,
  GraduationCap,
  Users,
  Compass,
} from 'lucide-react';

export interface GalleryItem {
  step?: string;
  category: string;
  title: string;
  description: string;
  imageUrl: string;
  imagePosition?: string;
  icon?: React.ComponentType<{ className?: string }>;
}

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    step: 'Step 01',
    category: 'CAMPUS COHORT & LEADERSHIP',
    title: 'Youth Leadership & Peer Fellowship',
    description:
      'Secondary scholars embodying school spirit, unity, and ambition on the campus grounds.',
    imageUrl: '/images/gallery-step-1.jpg',
    imagePosition: 'object-[center_15%]',
    icon: Users,
  },
  {
    step: 'Step 02',
    category: 'STUDENT SISTERHOOD & COMMUNITY',
    title: 'Student Camaraderie & Collaborative Life',
    description:
      'Scholars sharing sisterhood, mutual encouragement, and active extracurricular engagement.',
    imageUrl: '/images/gallery-step-2.jpg',
    imagePosition: 'object-[center_20%]',
    icon: Sparkles,
  },
  {
    step: 'Step 03',
    category: 'COMPETITIONS & EXCELLENCE',
    title: 'Championship Trophies & Academic Honors',
    description:
      'Outstanding student champions holding golden first-place trophies and awards in science, mathematics, and regional academic tournaments.',
    imageUrl: '/images/gallery-step-3.jpg',
    imagePosition: 'object-[center_22%]',
    icon: Trophy,
  },
  {
    step: 'Step 04',
    category: 'SCHOOL SPIRIT & ASSEMBLY',
    title: 'Vibrant Spirit & Campus Engagement',
    description:
      'Scholars actively engaging with vibrant energy, joy, and collaborative enthusiasm during school assemblies and interactive sessions.',
    imageUrl: '/images/gallery-4.jpg',
    imagePosition: 'object-[center_20%]',
    icon: Sparkles,
  },
  {
    step: 'Step 05',
    category: 'ACADEMIC HONORS & MERIT',
    title: 'Graduation Certificates & Leaving Convocations',
    description:
      'Secondary school scholars proudly presenting their graduation certificates, academic merit recognitions, and leaving certificates.',
    imageUrl: '/images/gallery-5.jpg',
    imagePosition: 'object-center',
    icon: GraduationCap,
  },
  {
    step: 'Step 06',
    category: 'GLOBAL GUIDANCE & ADMISSIONS',
    title: 'Universities from America Briefing at Bole Campus',
    description:
      'Senior scholars attending dedicated counseling and briefings from visiting American university representatives at Bole Campus.',
    imageUrl: '/images/gallery-6.jpg',
    imagePosition: 'object-[center_22%]',
    icon: Compass,
  },
];

const SLIDE_INTERVAL_MS = 2500; // Exactly 2.5 seconds automatic transition

export const StudentLifeGallery: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);

  // Check reduced-motion preferences
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    const handleChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  // Navigation handlers
  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % GALLERY_ITEMS.length);
  }, []);

  const handlePrev = useCallback(() => {
    setCurrentIndex((prev) => (prev === 0 ? GALLERY_ITEMS.length - 1 : prev - 1));
  }, []);

  const handleGoTo = useCallback((index: number) => {
    setCurrentIndex(index);
  }, []);

  // Automatic slideshow timer: exactly 2500ms
  useEffect(() => {
    if (isHovered || isPaused) return;

    const timer = setInterval(() => {
      handleNext();
    }, SLIDE_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isHovered, isPaused, currentIndex, handleNext]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (lightboxOpen) {
        if (e.key === 'ArrowRight') handleNext();
        if (e.key === 'ArrowLeft') handlePrev();
        if (e.key === 'Escape') setLightboxOpen(false);
        return;
      }

      if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, lightboxOpen]);

  // Touch swipe support for mobile & tablet
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const touchEndX = e.changedTouches[0]?.clientX ?? 0;
    const diff = touchStartX.current - touchEndX;

    if (Math.abs(diff) > 40) {
      if (diff > 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
    touchStartX.current = null;
  };

  const currentItem = GALLERY_ITEMS[currentIndex] ?? GALLERY_ITEMS[0]!;
  const nextIndex = (currentIndex + 1) % GALLERY_ITEMS.length;

  return (
    <>
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 lg:mb-10">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#E5A83B]" />
            STUDENT LIFE & EXPERIENCES
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl lg:text-[42px] font-serif font-black text-[#0B3A2C] tracking-tight">
            Learning Beyond Classrooms
          </h2>
          <p className="mt-1 text-sm sm:text-base text-slate-500 max-w-2xl font-normal">
            Experience vibrant moments, leadership journeys, competitions, and academic milestones from our school campus.
          </p>
        </div>

        {/* Live Slideshow Status & Controls */}
        <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
          {/* Pause / Play Toggle */}
          <button
            type="button"
            onClick={() => setIsPaused((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:text-[#0B3A2C] hover:border-[#0B3A2C] transition-all shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0B3A2C]/20"
            aria-label={isPaused ? 'Resume slideshow' : 'Pause slideshow'}
            title={isPaused ? 'Resume automatic slideshow' : 'Pause automatic slideshow'}
          >
            {isPaused ? (
              <>
                <Play className="w-3.5 h-3.5 text-emerald-600 fill-emerald-600" />
                <span>Play</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 text-[#E5A83B] fill-[#E5A83B]" />
                <span>Pause</span>
              </>
            )}
          </button>

          {/* Fullscreen Preview */}
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B3A2C] text-white text-xs font-bold uppercase tracking-wider hover:bg-[#07271D] transition-all shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0B3A2C]/40"
            aria-label="View Fullscreen Photo"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#E5A83B]" />
            <span>Fullscreen</span>
          </button>
        </div>
      </div>

      {/* Main Single Image Slider Container: fills entire container with object-fit: cover, bright, natural, with NO heavy black shade */}
      <div
        className="relative w-full h-[420px] sm:h-[500px] md:h-[560px] lg:h-[620px] rounded-3xl overflow-hidden shadow-xl bg-slate-100 border border-slate-200/80 group select-none"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        role="region"
        aria-roledescription="carousel"
        aria-label="School photo gallery slideshow"
      >
        {/* Animated 2.5s Progress Bar on Top */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-white/25 z-30 overflow-hidden">
          <div
            key={currentIndex + (isPaused || isHovered ? '-paused' : '-active')}
            className={`h-full bg-gradient-to-r from-[#E5A83B] via-emerald-400 to-[#E5A83B] ${
              isPaused || isHovered ? 'w-0' : 'animate-progress-2500'
            }`}
            style={{
              animationDuration: `${SLIDE_INTERVAL_MS}ms`,
              animationTimingFunction: 'linear',
              animationFillMode: 'forwards',
            }}
          />
        </div>

        {/* Slides Presentation: Only ONE active image visible at a time with smooth crossfade */}
        {GALLERY_ITEMS.map((item, index) => {
          const isActive = index === currentIndex;

          return (
            <div
              key={item.imageUrl}
              aria-hidden={!isActive}
              className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                isActive ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              {/* Main Crisp School Photograph: object-cover fills 100% of the container with no empty spaces or black borders */}
              <div className="relative w-full h-full overflow-hidden">
                <Image
                  src={item.imageUrl}
                  alt={item.title}
                  fill
                  priority={isActive || index === nextIndex}
                  sizes="(max-width: 768px) 100vw, (max-width: 1280px) 90vw, 1280px"
                  className={`object-cover ${item.imagePosition || 'object-center'} transition-transform ease-out ${
                    prefersReducedMotion ? 'duration-0' : 'duration-[2500ms]'
                  } ${isActive ? 'scale-100' : 'scale-105'}`}
                />
              </div>

              {/* Subtle, localized bottom gradient strictly behind the text (Top 70%+ is 100% bright, natural, and shade-free) */}
              <div className="absolute inset-x-0 bottom-0 h-40 sm:h-48 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />

              {/* Subtle Top-Right Counter Pill */}
              <div className="absolute top-5 right-5 sm:top-6 sm:right-6 z-20 pointer-events-none">
                <div className="px-3.5 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/20 text-white text-xs font-bold tracking-wider flex items-center gap-1.5 shadow-md">
                  <span className="text-[#E5A83B]">0{index + 1}</span>
                  <span className="text-white/40">/</span>
                  <span className="text-slate-200">0{GALLERY_ITEMS.length}</span>
                </div>
              </div>

              {/* Image Information & Captions: high readability against subtle bottom gradient */}
              <div className="absolute bottom-6 sm:bottom-8 left-5 sm:left-10 right-5 sm:right-28 z-20 pointer-events-none text-white">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.22em] text-[#E5A83B] bg-black/45 px-2.5 py-0.5 rounded-md backdrop-blur-xs border border-white/10">
                    {item.category}
                  </span>
                  {item.step && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#0B3A2C]/90 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-white shadow-xs border border-white/20 flex items-center gap-1 backdrop-blur-xs">
                      <Sparkles className="w-3 h-3 text-[#E5A83B]" />
                      <span>{item.step}</span>
                    </span>
                  )}
                </div>

                <h3 className="text-xl sm:text-2xl md:text-3xl font-bold text-white tracking-tight leading-snug drop-shadow-md max-w-3xl">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs sm:text-sm md:text-base text-slate-100 line-clamp-2 max-w-2xl font-normal leading-relaxed drop-shadow-sm">
                  {item.description}
                </p>
              </div>
            </div>
          );
        })}

        {/* Navigation Arrow: Previous */}
        <button
          type="button"
          onClick={handlePrev}
          className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/40 hover:bg-black/75 backdrop-blur-md text-white border border-white/20 flex items-center justify-center transition-all duration-200 hover:scale-110 shadow-lg cursor-pointer focus:outline-none focus:ring-2 focus:ring-white/40"
          aria-label="Previous photograph"
          title="Previous photograph"
        >
          <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
        </button>

        {/* Navigation Arrow: Next */}
        <button
          type="button"
          onClick={handleNext}
          className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/40 hover:bg-black/75 backdrop-blur-md text-white border border-white/20 flex items-center justify-center transition-all duration-200 hover:scale-110 shadow-lg cursor-pointer focus:outline-none focus:ring-2 focus:ring-white/40"
          aria-label="Next photograph"
          title="Next photograph"
        >
          <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
        </button>

        {/* Bottom Pagination Dots */}
        <div className="absolute bottom-5 sm:bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 sm:gap-2.5 px-4 py-2 rounded-full bg-black/45 backdrop-blur-md border border-white/15 shadow-lg">
          {GALLERY_ITEMS.map((item, dotIndex) => {
            const isCurrent = dotIndex === currentIndex;
            return (
              <button
                key={item.imageUrl}
                type="button"
                onClick={() => handleGoTo(dotIndex)}
                className={`transition-all duration-300 rounded-full cursor-pointer focus:outline-none ${
                  isCurrent
                    ? 'w-7 sm:w-8 h-2 sm:h-2.5 bg-[#E5A83B] shadow-sm'
                    : 'w-2 sm:w-2.5 h-2 sm:h-2.5 bg-white/40 hover:bg-white/80'
                }`}
                aria-label={`Jump to slide ${dotIndex + 1}: ${item.title}`}
                title={item.title}
              />
            );
          })}
        </div>

        {/* Hover Pause Notification Hint */}
        {isHovered && !isPaused && (
          <div className="hidden sm:flex absolute top-5 left-5 z-20 items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 backdrop-blur-md text-white text-[11px] font-semibold border border-white/15 animate-in fade-in duration-200">
            <Pause className="w-3 h-3 text-[#E5A83B]" />
            <span>Hover paused</span>
          </div>
        )}
      </div>

      {/* Structured 6-Item Interactive Showcase Row */}
      <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {GALLERY_ITEMS.map((item, thumbIndex) => {
          const isSelected = thumbIndex === currentIndex;

          return (
            <button
              key={item.imageUrl}
              type="button"
              onClick={() => handleGoTo(thumbIndex)}
              className={`text-left p-2.5 rounded-2xl transition-all duration-300 flex flex-col gap-2 cursor-pointer border ${
                isSelected
                  ? 'bg-white border-[#0B3A2C] ring-2 ring-[#0B3A2C]/20 shadow-md -translate-y-1'
                  : 'bg-white/70 hover:bg-white border-slate-200/70 hover:border-slate-300 opacity-80 hover:opacity-100 shadow-xs'
              }`}
            >
              {/* Thumbnail Container */}
              <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden bg-slate-100">
                <Image
                  src={item.imageUrl}
                  alt={item.title}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 16vw"
                  className={`object-cover ${item.imagePosition || 'object-center'}`}
                />
                {item.step && (
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-[#0B3A2C]/90 text-[9px] font-black uppercase text-white tracking-wider backdrop-blur-xs">
                    {item.step}
                  </span>
                )}
                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/60 text-[9px] font-bold text-white tracking-wider backdrop-blur-xs">
                  0{thumbIndex + 1}
                </span>
              </div>

              {/* Title & Category */}
              <div className="px-1 pb-1">
                <span className="block text-[9px] font-black uppercase tracking-wider text-[#D48B38] truncate">
                  {item.category.split('&')[0]}
                </span>
                <p className="text-xs font-bold text-slate-800 line-clamp-1 leading-snug">
                  {item.title}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Fullscreen Lightbox Modal */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          {/* Close Button */}
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute top-5 right-5 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors z-50 focus:outline-none cursor-pointer"
            aria-label="Close fullscreen view"
          >
            <X className="w-6 h-6" />
          </button>

          {/* Modal Prev Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            className="absolute left-4 sm:left-8 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-colors z-50 focus:outline-none cursor-pointer"
            aria-label="Previous photo"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          {/* Modal Next Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            className="absolute right-4 sm:right-8 top-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-colors z-50 focus:outline-none cursor-pointer"
            aria-label="Next photo"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          {/* Modal Container */}
          <div
            className="relative max-w-5xl w-full max-h-[92vh] flex flex-col bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative w-full h-[60vh] sm:h-[70vh] bg-black">
              <Image
                src={currentItem.imageUrl}
                alt={currentItem.title}
                fill
                className="object-contain"
                sizes="(max-width: 1280px) 100vw, 1280px"
                priority
              />
            </div>

            {/* Bottom Modal Caption */}
            <div className="p-5 sm:p-6 bg-slate-950 text-white border-t border-white/10 flex flex-col space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#E5A83B]">
                  {currentItem.category} • PHOTO {currentIndex + 1} OF {GALLERY_ITEMS.length}
                </span>
                {currentItem.step && (
                  <span className="px-2 py-0.5 rounded-full bg-[#0B3A2C] text-[10px] font-bold uppercase tracking-wider text-white border border-white/20">
                    {currentItem.step}
                  </span>
                )}
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                {currentItem.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 font-normal leading-relaxed">
                {currentItem.description}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const StudentLifeSection: React.FC = () => {
  return (
    <section id="gallery" className="py-20 lg:py-24 bg-[#F9FBFA] border-t border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <StudentLifeGallery />
      </div>
    </section>
  );
};
