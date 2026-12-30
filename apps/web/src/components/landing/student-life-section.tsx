'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface GalleryItem {
  category: string;
  title: string;
  description: string;
  imageUrl: string;
  objectPosition?: string;
}

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    category: 'CAMPUS COHORT & LEADERSHIP',
    title: 'Youth Leadership & Peer Fellowship',
    description:
      'Secondary scholars embodying school spirit, unity, and ambition on our Bole Bulbula, Addis Ababa campus.',
    imageUrl: '/images/gallery-step-1.jpg',
    objectPosition: 'center 20%',
  },
  {
    category: 'STUDENT SISTERHOOD & COMMUNITY',
    title: 'Student Camaraderie & Collaborative Life',
    description:
      'Scholars sharing mutual encouragement, teamwork, and active co-curricular engagement.',
    imageUrl: '/images/gallery-step-2.jpg',
    objectPosition: 'center 20%',
  },
  {
    category: 'COMPETITIONS & EXCELLENCE',
    title: 'Championship Trophies & Academic Honors',
    description:
      'Student champions celebrating top awards in science, mathematics, and inter-school academic tournaments.',
    imageUrl: '/images/gallery-step-3.jpg',
    objectPosition: 'center 22%',
  },
  {
    category: 'SCHOOL SPIRIT & ASSEMBLY',
    title: 'Vibrant Spirit & Campus Engagement',
    description:
      'Scholars actively participating in campus assemblies, debates, and interactive community sessions.',
    imageUrl: '/images/gallery-4.jpg',
    objectPosition: 'center 45%',
  },
  {
    category: 'ACADEMIC HONORS & MERIT',
    title: 'Graduation Certificates & Leaving Convocations',
    description:
      'Graduating scholars proudly presenting academic merit recognitions and leaving certificates.',
    imageUrl: '/images/gallery-5.jpg',
    objectPosition: 'center center',
  },
];

const SLIDE_INTERVAL_MS = 3000;

export const StudentLifeGallery: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const [furthest, setFurthest] = useState(0);
  useEffect(() => {
    setFurthest((f) => Math.max(f, currentIndex === 0 && f === 0 ? 0 : currentIndex + 1));
  }, [currentIndex]);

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

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % GALLERY_ITEMS.length);
  }, []);

  const handlePrev = useCallback(() => {
    setCurrentIndex((prev) => (prev === 0 ? GALLERY_ITEMS.length - 1 : prev - 1));
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) return undefined;
    const timer = setInterval(() => {
      handleNext();
    }, SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [prefersReducedMotion, handleNext]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const touchEndX = e.changedTouches[0]?.clientX ?? 0;
    const diff = touchStartX.current - touchEndX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) handleNext();
      else handlePrev();
    }
    touchStartX.current = null;
  };

  const currentItem = GALLERY_ITEMS[currentIndex] ?? GALLERY_ITEMS[0]!;

  return (
    <div className="space-y-8">
      {/* Section Header — Clean Editorial Typography without Pause/Play/Fullscreen clutter */}
      <div className="max-w-2xl">
        <div className="inline-flex items-center gap-2.5 mb-2">
          <span className="h-0.5 w-7 bg-[#540518]" />
          <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#540518]">
            STUDENT LIFE &amp; EXPERIENCES
          </span>
        </div>
        <h2 className="mt-1 text-3xl sm:text-4xl lg:text-[40px] font-serif font-bold text-[#0B1843] tracking-tight">
          Learning Beyond Classrooms
        </h2>
        <p className="mt-2 text-sm sm:text-base text-slate-600 font-normal leading-relaxed">
          Experience leadership journeys, competitions, student fellowship, and academic milestones across our campus.
        </p>
      </div>

      {/* Single Main Showcase Stage with Automatic Smooth Crossfade */}
      <div
        className="relative w-full h-[300px] sm:h-[420px] lg:h-[520px] rounded-2xl overflow-hidden shadow-xl border border-[#D4DCF0] bg-[#07102E] group"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        aria-roledescription="carousel"
        aria-label="Student life showcase"
      >
        {GALLERY_ITEMS.map((item, idx) => {
          const isActive = idx === currentIndex;
          return (
            <div
              key={item.imageUrl}
              className={`absolute inset-0 transition-[opacity,transform] duration-700 ease-out ${
                isActive
                  ? 'opacity-100 scale-100 z-10'
                  : 'opacity-0 scale-[1.03] z-0 pointer-events-none'
              }`}
              aria-hidden={!isActive}
            >
              {/* Only pictures already shown and the next one; the rest are not downloaded ahead of time. */}
              {idx <= furthest && (
              <Image
                src={item.imageUrl}
                alt={item.title}
                fill
                className="object-cover"
                style={{ objectPosition: item.objectPosition ?? 'center center' }}
                sizes="(max-width: 768px) 100vw, (max-width: 1280px) 92vw, 1216px"
              />
              )}
            </div>
          );
        })}

        {/* Readable Crest Navy Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#07102E]/90 via-[#0B1843]/30 to-transparent z-20 pointer-events-none" />

        {/* Unobtrusive Navigation Controls (Desktop Hover / Touch Accessible) */}
        <button
          type="button"
          onClick={handlePrev}
          aria-label="Previous highlight"
          className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#07102E]/65 hover:bg-[#540518] border border-white/25 text-white flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleNext}
          aria-label="Next highlight"
          className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#07102E]/65 hover:bg-[#540518] border border-white/25 text-white flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Bottom Caption & Minimal Slide Indicators */}
        <div className="absolute bottom-0 inset-x-0 z-30 p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1.5 border-l-4 border-[#DFB478] pl-4">
            <span className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              {currentItem.category}
            </span>
            <h3 className="text-xl sm:text-2xl lg:text-3xl font-serif font-bold text-white tracking-tight leading-snug">
              {currentItem.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed line-clamp-2">
              {currentItem.description}
            </p>
          </div>

          <div className="flex items-center gap-0.5 shrink-0 self-start sm:self-end pb-1">
            {GALLERY_ITEMS.map((item, idx) => (
              <button
                key={item.title}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`View slide ${idx + 1}: ${item.title}`}
                aria-current={idx === currentIndex ? 'true' : undefined}
                className="group/dot flex h-6 min-w-6 items-center justify-center cursor-pointer"
              >
                <span
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    idx === currentIndex ? 'w-7 bg-[#DFB478]' : 'w-2 bg-white/40 group-hover/dot:bg-white/75'
                  }`}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const StudentLifeSection: React.FC = () => {
  return (
    <section id="gallery" className="py-20 lg:py-24 bg-[#FAF9F6] border-t border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <StudentLifeGallery />
      </div>
    </section>
  );
};
