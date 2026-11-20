'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  X,
  ChevronLeft,
  ChevronRight,
  Maximize2,
} from 'lucide-react';

interface GalleryItem {
  category: string;
  title: string;
  description: string;
  imageUrl: string;
}

const GALLERY_ITEMS: GalleryItem[] = [
  {
    category: 'STUDENT COHORT & LEADERSHIP',
    title: 'Student Leadership & Peer Fellowship',
    description:
      'Secondary scholars embodying unity, determination, and camaraderie on campus stairs, championing the school motto Built Within and Ethiopia Dreams Big.',
    imageUrl: '/images/gallery-1.jpg',
  },
  {
    category: 'NATIONAL HERITAGE & CIVICS',
    title: 'Cultural Heritage & National Pride Celebration',
    description:
      'Scholars proudly celebrating Ethiopian national heritage, civic pride, and cultural identity in full uniform during campus festivities.',
    imageUrl: '/images/gallery-2.jpg',
  },
  {
    category: 'DIGITAL LITERACY & STEM',
    title: 'Digital Literacy & Active Classroom Engagement',
    description:
      'Students actively engaging with energy, joy, and collaborative enthusiasm during interactive technology and media sessions.',
    imageUrl: '/images/gallery-4.jpg',
  },
  {
    category: 'ACADEMIC HONORS',
    title: 'Graduation Certificates & Leaving Convocations',
    description:
      'Secondary school scholars proudly presenting their graduation certificates, academic merit recognitions, and leaving certificates.',
    imageUrl: '/images/gallery-7.jpg',
  },
  {
    category: 'COMPETITIONS & EXCELLENCE',
    title: 'Championship Trophies & Science Honors',
    description:
      'Outstanding student champions holding golden first-place trophies and awards in science, mathematics, and regional academic tournaments.',
    imageUrl: '/images/gallery-8.jpg',
  },
  {
    category: 'GLOBAL PARTNERSHIPS',
    title: 'Universities from America Briefing at Bole Campus',
    description:
      'Senior students attending dedicated counseling and briefings from visiting American university representatives at Bole Campus.',
    imageUrl: '/images/gallery-9.jpg',
  },
];

export const StudentLifeGallery: React.FC = () => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const displayedItems = isExpanded || GALLERY_ITEMS.length <= 6
    ? GALLERY_ITEMS
    : GALLERY_ITEMS.slice(0, 6);

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (lightboxIndex !== null) {
      setLightboxIndex((prev) => (prev === 0 ? GALLERY_ITEMS.length - 1 : (prev ?? 0) - 1));
    }
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (lightboxIndex !== null) {
      setLightboxIndex((prev) => ((prev ?? 0) + 1) % GALLERY_ITEMS.length);
    }
  };

  const handleToggleOrOpen = () => {
    if (GALLERY_ITEMS.length > 6) {
      setIsExpanded(!isExpanded);
    } else {
      setLightboxIndex(0);
    }
  };

  return (
    <>
      {/* Header with Title Left & View Gallery Button Right */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10 lg:mb-12">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
            STUDENT LIFE
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl lg:text-[40px] font-serif font-black text-[#0B3A2C] tracking-tight">
            Learning Beyond Classrooms
          </h2>
        </div>

        {/* Interactive View Gallery Toggle Button */}
        <button
          type="button"
          onClick={handleToggleOrOpen}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold uppercase tracking-[0.18em] text-slate-700 hover:border-[#0B3A2C] hover:text-[#0B3A2C] hover:shadow-sm transition-all bg-white shadow-xs shrink-0 self-start sm:self-auto cursor-pointer focus:outline-none"
          aria-label={GALLERY_ITEMS.length > 6 ? (isExpanded ? 'Show Less' : 'View Gallery') : 'Open Photo Gallery Preview'}
        >
          <span>{GALLERY_ITEMS.length > 6 ? (isExpanded ? 'Show Less' : 'View Gallery') : 'View Gallery'}</span>
          {GALLERY_ITEMS.length > 6 ? (
            isExpanded ? (
              <ChevronUp className="w-4 h-4 text-[#0B3A2C]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#0B3A2C]" />
            )
          ) : (
            <Maximize2 className="w-3.5 h-3.5 text-[#0B3A2C]" />
          )}
        </button>
      </div>

      {/* Dynamic Photo Grid */}
      <div
        className={`grid gap-6 lg:gap-8 ${
          displayedItems.length === 4
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {displayedItems.map((item, index) => (
          <div
            key={item.imageUrl}
            onClick={() => setLightboxIndex(index)}
            className="bg-white rounded-2xl overflow-hidden border border-slate-100 shadow-sm hover:shadow-md transition-all duration-300 group flex flex-col cursor-pointer animate-in fade-in duration-300"
          >
            {/* Photo Container with Category Badge */}
            <div className="relative h-52 sm:h-56 w-full overflow-hidden bg-slate-100 flex-shrink-0">
              <Image
                src={item.imageUrl}
                alt={item.title}
                fill
                className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              />

              {/* Hover overlay hint */}
              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <div className="w-9 h-9 rounded-full bg-white/80 backdrop-blur-sm flex items-center justify-center text-slate-800 shadow">
                  <Maximize2 className="w-4 h-4" />
                </div>
              </div>

              {/* Dark Green Tag Badge on Photo */}
              <div className="absolute bottom-3 left-3 px-3 py-1 rounded-md bg-[#0A4D39]/90 backdrop-blur-sm text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-[#E5A83B] shadow-sm border border-white/10">
                {item.category}
              </div>
            </div>

            {/* Text Content */}
            <div className="p-6 sm:p-7 flex-1 flex flex-col justify-start space-y-2.5">
              <h3 className="text-lg font-bold text-slate-900 group-hover:text-[#0B3A2C] transition-colors leading-snug tracking-tight">
                {item.title}
              </h3>
              <p className="text-sm text-slate-500 leading-relaxed font-normal">
                {item.description}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Bottom Expansion Banner Indicator when more than 6 items exist and not expanded */}
      {!isExpanded && GALLERY_ITEMS.length > 6 && (
        <div className="mt-10 flex justify-center">
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0B3A2C] hover:text-[#07241C] py-2 px-4 rounded-lg hover:bg-emerald-50/60 transition-colors cursor-pointer"
          >
            <span>+{GALLERY_ITEMS.length - 6} More Campus Photos in Gallery</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Interactive Lightbox Modal */}
      {lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200"
          onClick={() => setLightboxIndex(null)}
          role="dialog"
          aria-modal="true"
        >
          {/* Close Button */}
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors z-50 focus:outline-none cursor-pointer"
            aria-label="Close photo preview"
          >
            <X className="w-6 h-6" />
          </button>

          {/* Prev Button */}
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-4 sm:left-8 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-colors z-50 focus:outline-none cursor-pointer"
            aria-label="Previous photo"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          {/* Next Button */}
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-4 sm:right-8 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-colors z-50 focus:outline-none cursor-pointer"
            aria-label="Next photo"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          {/* Modal Container */}
          <div
            className="relative max-w-4xl w-full max-h-[90vh] flex flex-col bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative w-full h-[55vh] sm:h-[65vh] bg-black">
              <Image
                src={GALLERY_ITEMS[lightboxIndex].imageUrl}
                alt={GALLERY_ITEMS[lightboxIndex].title}
                fill
                className="object-contain"
                sizes="(max-width: 1024px) 100vw, 80vw"
                priority
              />
            </div>

            {/* Bottom Caption */}
            <div className="p-5 sm:p-6 bg-slate-950 text-white border-t border-white/10 flex flex-col space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#E5A83B]">
                {GALLERY_ITEMS[lightboxIndex].category} • PHOTO {lightboxIndex + 1} OF{' '}
                {GALLERY_ITEMS.length}
              </span>
              <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                {GALLERY_ITEMS[lightboxIndex].title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 font-normal leading-relaxed">
                {GALLERY_ITEMS[lightboxIndex].description}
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
