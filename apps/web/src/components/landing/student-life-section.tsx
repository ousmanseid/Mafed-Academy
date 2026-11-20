'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Sparkles,
  Heart,
  MessageCircle,
  Share2,
  Check,
  Grid3X3,
  LayoutGrid,
  Camera,
} from 'lucide-react';

export interface GalleryPhoto {
  id: string;
  category:
    | 'Students'
    | 'School Events'
    | 'Campus Life'
    | 'Classrooms & Labs'
    | 'Graduation & Honors'
    | 'Extracurricular';
  title: string;
  description: string;
  imageUrl: string;
  step?: string;
  likes: number;
  comments: number;
  featured?: boolean; // For bento composition sizing
}

export const ALL_GALLERY_PHOTOS: GalleryPhoto[] = [
  {
    id: 'photo-01',
    step: 'Step 01',
    category: 'Students',
    title: 'Youth Leadership & Peer Fellowship',
    description:
      'Secondary scholars embodying school spirit, unity, and ambition on the campus grounds.',
    imageUrl: '/images/gallery-step-1.jpg',
    likes: 384,
    comments: 29,
    featured: true,
  },
  {
    id: 'photo-02',
    step: 'Step 02',
    category: 'School Events',
    title: 'National Pride & Cultural Celebration',
    description:
      'Scholars proudly celebrating Ethiopian identity, civic values, and cultural heritage.',
    imageUrl: '/images/gallery-step-2.jpg',
    likes: 426,
    comments: 38,
  },
  {
    id: 'photo-03',
    step: 'Step 03',
    category: 'Students',
    title: 'Student Sisterhood & Collaborative Life',
    description:
      'Scholars sharing sisterhood, mutual encouragement, and active extracurricular engagement.',
    imageUrl: '/images/gallery-step-3.jpg',
    likes: 312,
    comments: 24,
  },
  {
    id: 'photo-04',
    category: 'Classrooms & Labs',
    title: 'Digital Literacy & Active Engagement',
    description:
      'Scholars actively engaging with energy, joy, and collaborative enthusiasm during interactive technology sessions.',
    imageUrl: '/images/gallery-4.jpg',
    likes: 275,
    comments: 18,
  },
  {
    id: 'photo-05',
    category: 'Graduation & Honors',
    title: 'Graduation Certificates & Leaving Convocations',
    description:
      'Secondary school scholars proudly presenting their graduation certificates, academic merit recognitions, and leaving certificates.',
    imageUrl: '/images/gallery-7.jpg',
    likes: 541,
    comments: 67,
    featured: true,
  },
  {
    id: 'photo-06',
    category: 'Graduation & Honors',
    title: 'Championship Trophies & Science Honors',
    description:
      'Outstanding student champions holding golden first-place trophies and awards in regional academic tournaments.',
    imageUrl: '/images/gallery-8.jpg',
    likes: 398,
    comments: 44,
  },
  {
    id: 'photo-07',
    category: 'Campus Life',
    title: 'International University Briefing at Bole Campus',
    description:
      'Senior scholars attending dedicated counseling and briefings from visiting American university representatives at Bole Campus.',
    imageUrl: '/images/gallery-9.jpg',
    likes: 342,
    comments: 26,
  },
  {
    id: 'photo-08',
    category: 'Classrooms & Labs',
    title: 'Smart Interactive Classrooms',
    description:
      'Digital instruction rooms equipped with smart multimedia boards, audiovisual aids, and collaborative student workstations.',
    imageUrl: '/images/facility-classrooms.jpg',
    likes: 219,
    comments: 16,
  },
  {
    id: 'photo-09',
    category: 'Classrooms & Labs',
    title: 'Advanced Science Laboratories',
    description:
      'Fully equipped natural science laboratories promoting hands-on experimentation in physics, chemistry, and biology.',
    imageUrl: '/images/facility-labs.jpg',
    likes: 268,
    comments: 21,
  },
  {
    id: 'photo-10',
    category: 'Campus Life',
    title: 'Digital & Research Library',
    description:
      'A rich collection of volumes, reference archives, and e-learning terminals nurturing independent scholarly inquiry.',
    imageUrl: '/images/facility-library.jpg',
    likes: 234,
    comments: 19,
  },
  {
    id: 'photo-11',
    category: 'Extracurricular',
    title: 'Campus Garden & Extracurricular Gatherings',
    description:
      'Students collaborating outdoors in secondary school uniforms during eco-club and peer-learning sessions.',
    imageUrl: '/images/gallery-1.jpg',
    likes: 195,
    comments: 14,
  },
  {
    id: 'photo-12',
    category: 'School Events',
    title: 'Cultural Field Trips & National Heritage',
    description:
      'Student excursions celebrating national pride, civics education, and experiential cultural discovery across Ethiopia.',
    imageUrl: '/images/gallery-2.jpg',
    likes: 356,
    comments: 31,
  },
];

export const CATEGORIES = [
  'All Photos',
  'Students',
  'School Events',
  'Campus Life',
  'Classrooms & Labs',
  'Graduation & Honors',
  'Extracurricular',
] as const;

export type CategoryType = (typeof CATEGORIES)[number];

export const StudentLifeGallery: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>('All Photos');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [likedPhotoIds, setLikedPhotoIds] = useState<Set<string>>(new Set());
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<'bento' | 'square'>('bento');

  const filteredPhotos =
    selectedCategory === 'All Photos'
      ? ALL_GALLERY_PHOTOS
      : ALL_GALLERY_PHOTOS.filter((p) => p.category === selectedCategory);

  const currentLightboxPhoto =
    lightboxIndex !== null &&
    lightboxIndex >= 0 &&
    lightboxIndex < filteredPhotos.length
      ? filteredPhotos[lightboxIndex]
      : null;

  // Keyboard navigation for Lightbox
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (lightboxIndex === null) return;
      if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev + 1) % filteredPhotos.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null
            ? 0
            : prev === 0
            ? filteredPhotos.length - 1
            : prev - 1
        );
      } else if (e.key === 'Escape') {
        setLightboxIndex(null);
      }
    },
    [lightboxIndex, filteredPhotos.length]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (lightboxIndex !== null) {
      setLightboxIndex((prev) =>
        prev === 0 ? filteredPhotos.length - 1 : (prev ?? 0) - 1
      );
    }
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (lightboxIndex !== null) {
      setLightboxIndex((prev) => ((prev ?? 0) + 1) % filteredPhotos.length);
    }
  };

  const toggleLike = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setLikedPhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleShare = async (e: React.MouseEvent, photo: GalleryPhoto) => {
    e.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(
          `${window.location.origin}#gallery`
        );
        setCopiedShareId(photo.id);
        setTimeout(() => setCopiedShareId(null), 2000);
      } catch {
        // Fallback
      }
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* 1. Header Section with School Branding & Layout Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-slate-200/80 pb-6 sm:pb-8">
        <div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-900/5 border border-emerald-900/10 text-[#0B3A2C] mb-3">
            <Sparkles className="w-3.5 h-3.5 text-[#D48B38]" />
            <span className="text-[11px] font-black uppercase tracking-[0.22em] text-[#D48B38]">
              Campus Life &amp; Experiences
            </span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif font-black text-[#0B3A2C] tracking-tight leading-tight">
            Learning Beyond Classrooms
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600 font-sans max-w-2xl leading-relaxed">
            A vibrant gallery of fellowship, STEM discovery, civic heritage, and school pride across our Bole Bulbula and Saris campuses.
          </p>
        </div>

        {/* Controls: Layout Switcher & Total Count */}
        <div className="flex items-center gap-3 shrink-0 self-start md:self-auto">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-600">
            <Camera className="w-3.5 h-3.5 text-[#D48B38]" />
            <span>{filteredPhotos.length} Photos</span>
          </div>

          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setLayoutMode('bento')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                layoutMode === 'bento'
                  ? 'bg-[#0B3A2C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Curated Editorial Layout"
              aria-label="Curated Editorial Layout"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Curated</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('square')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                layoutMode === 'square'
                  ? 'bg-[#0B3A2C] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Classic Square Grid Layout"
              aria-label="Classic Square Grid Layout"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Square</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Category Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {CATEGORIES.map((cat) => {
          const isActive = selectedCategory === cat;
          const count =
            cat === 'All Photos'
              ? ALL_GALLERY_PHOTOS.length
              : ALL_GALLERY_PHOTOS.filter((p) => p.category === cat).length;

          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all duration-300 cursor-pointer ${
                isActive
                  ? 'bg-[#0B3A2C] text-white shadow-sm ring-2 ring-[#0B3A2C]/20'
                  : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 hover:text-slate-900'
              }`}
            >
              <span>{cat}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${
                  isActive
                    ? 'bg-[#E5A83B] text-[#0B3A2C] font-black'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 3. Instagram-Inspired Compact Image Grid */}
      <div
        className={`w-full grid gap-2 sm:gap-2.5 lg:gap-3 transition-all duration-300 ${
          layoutMode === 'bento'
            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 auto-rows-[180px] sm:auto-rows-[220px] lg:auto-rows-[260px]'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
        }`}
      >
        {filteredPhotos.map((photo, index) => {
          const isLiked = likedPhotoIds.has(photo.id);
          const likeCount = photo.likes + (isLiked ? 1 : 0);
          const isFeatured = layoutMode === 'bento' && (photo.featured || index === 0);

          return (
            <div
              key={photo.id}
              onClick={() => setLightboxIndex(index)}
              className={`group relative rounded-xl sm:rounded-2xl overflow-hidden cursor-pointer select-none bg-slate-900 transition-all duration-300 ease-out hover:z-20 hover:scale-[1.02] hover:shadow-2xl hover:shadow-black/50 ring-1 ring-slate-900/10 ${
                layoutMode === 'bento'
                  ? isFeatured
                    ? 'col-span-2 row-span-2'
                    : 'col-span-1 row-span-1'
                  : 'aspect-square'
              }`}
            >
              {/* Photo Image with smooth zoom on hover */}
              <Image
                src={photo.imageUrl}
                alt={photo.title}
                fill
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                className="object-cover object-center transition-transform duration-500 ease-out group-hover:scale-110"
                priority={index < 4}
              />

              {/* Subtle Default Bottom Gradient */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60 group-hover:opacity-0 transition-opacity duration-300 pointer-events-none" />

              {/* Step Tag (when present, visible in idle) */}
              {photo.step && (
                <div className="absolute top-2.5 left-2.5 z-10 px-2.5 py-0.5 rounded-md bg-[#0B3A2C]/90 backdrop-blur-sm text-[10px] font-black uppercase tracking-wider text-white border border-white/20 flex items-center gap-1 shadow-xs group-hover:opacity-0 transition-opacity duration-200">
                  <Sparkles className="w-2.5 h-2.5 text-[#E5A83B]" />
                  <span>{photo.step}</span>
                </div>
              )}

              {/* Instagram-Inspired Dark Hover Overlay with Action Icons */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/30 opacity-0 group-hover:opacity-100 transition-all duration-300 p-3.5 sm:p-5 flex flex-col justify-between text-white backdrop-blur-[1px]">
                {/* Top Overlay Bar: Category Tag & Maximize Cue */}
                <div className="flex items-center justify-between transform -translate-y-2 group-hover:translate-y-0 transition-transform duration-300">
                  <span className="px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-md text-[10px] font-black uppercase tracking-wider text-[#E5A83B] border border-white/10">
                    {photo.category}
                  </span>
                  <span className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/30 backdrop-blur-md flex items-center justify-center text-white transition-colors">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </span>
                </div>

                {/* Center Overlay: Instagram Action Icons (Like, Comment, Share) */}
                <div className="flex items-center justify-center gap-5 sm:gap-7 my-auto transform scale-90 group-hover:scale-100 transition-transform duration-300">
                  {/* Like Action */}
                  <button
                    type="button"
                    onClick={(e) => toggleLike(e, photo.id)}
                    className="flex items-center gap-1.5 text-white hover:text-rose-400 transition-all cursor-pointer focus:outline-none"
                    aria-label={`Like photo: ${photo.title}`}
                  >
                    <Heart
                      className={`w-5 h-5 sm:w-6 sm:h-6 transition-transform hover:scale-125 ${
                        isLiked
                          ? 'fill-rose-500 text-rose-500'
                          : 'text-white fill-transparent hover:text-rose-400'
                      }`}
                    />
                    <span className="font-bold text-xs sm:text-sm font-mono">
                      {likeCount}
                    </span>
                  </button>

                  {/* Comment Count */}
                  <div className="flex items-center gap-1.5 text-white/90">
                    <MessageCircle className="w-5 h-5 sm:w-6 sm:h-6" />
                    <span className="font-bold text-xs sm:text-sm font-mono">
                      {photo.comments}
                    </span>
                  </div>

                  {/* Share Action */}
                  <button
                    type="button"
                    onClick={(e) => handleShare(e, photo)}
                    className="text-white hover:text-[#E5A83B] transition-all cursor-pointer focus:outline-none"
                    title="Copy Share Link"
                    aria-label="Share photo link"
                  >
                    {copiedShareId === photo.id ? (
                      <Check className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400" />
                    ) : (
                      <Share2 className="w-5 h-5 sm:w-6 sm:h-6 hover:scale-110 transition-transform" />
                    )}
                  </button>
                </div>

                {/* Bottom Overlay: Title, Short Description, and Click Indicator */}
                <div className="space-y-1 transform translate-y-2 group-hover:translate-y-0 transition-transform duration-300">
                  <h4 className="text-xs sm:text-sm font-serif font-bold text-white tracking-tight leading-snug line-clamp-1">
                    {photo.title}
                  </h4>
                  <p className="text-[11px] sm:text-xs text-slate-300 line-clamp-2 leading-tight font-normal">
                    {photo.description}
                  </p>
                  <span className="text-[10px] text-[#E5A83B] font-bold uppercase tracking-wider block pt-1">
                    Click to view full photo &rarr;
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Full-Screen Image Lightbox Modal */}
      {currentLightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex items-center justify-center p-2 sm:p-6 animate-in fade-in duration-200"
          onClick={() => setLightboxIndex(null)}
          role="dialog"
          aria-modal="true"
        >
          {/* Close Button Top Right */}
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            className="absolute top-4 right-4 sm:top-6 sm:right-6 w-11 h-11 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-all z-50 focus:outline-none cursor-pointer shadow-lg"
            aria-label="Close photo preview"
          >
            <X className="w-6 h-6 stroke-[2.5]" />
          </button>

          {/* Left Arrow Button */}
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-2 sm:left-6 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-all z-50 focus:outline-none cursor-pointer shadow-lg backdrop-blur-sm"
            aria-label="Previous photo (Left Arrow)"
          >
            <ChevronLeft className="w-7 h-7 stroke-[2.5]" />
          </button>

          {/* Right Arrow Button */}
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-2 sm:right-6 top-1/2 -translate-y-1/2 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center transition-all z-50 focus:outline-none cursor-pointer shadow-lg backdrop-blur-sm"
            aria-label="Next photo (Right Arrow)"
          >
            <ChevronRight className="w-7 h-7 stroke-[2.5]" />
          </button>

          {/* Main Modal Card */}
          <div
            className="relative max-w-4xl w-full max-h-[92vh] flex flex-col bg-slate-950 rounded-2xl sm:rounded-3xl overflow-hidden shadow-2xl border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-slate-900/90 border-b border-white/10 flex items-center justify-between text-white">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-[#0B3A2C] border border-[#E5A83B] flex items-center justify-center text-[#E5A83B] font-serif font-black text-xs">
                  M
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-xs sm:text-sm text-white">
                      MAFED Academy
                    </span>
                    <span className="w-3.5 h-3.5 rounded-full bg-blue-500 text-white flex items-center justify-center text-[8px] font-black">
                      ✓
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 block">
                    Bole Bulbula &amp; Saris Campuses, Addis Ababa
                  </span>
                </div>
              </div>

              {/* Photo Index Counter */}
              <div className="px-3 py-1 rounded-full bg-white/10 text-xs font-mono font-bold text-[#E5A83B]">
                {(lightboxIndex ?? 0) + 1} / {filteredPhotos.length}
              </div>
            </div>

            {/* Central Photo Viewport */}
            <div className="relative w-full h-[52vh] sm:h-[62vh] bg-black">
              <Image
                src={currentLightboxPhoto.imageUrl}
                alt={currentLightboxPhoto.title}
                fill
                className="object-contain"
                sizes="(max-width: 1024px) 100vw, 85vw"
                priority
              />
            </div>

            {/* Modal Bottom Narrative & Interaction Bar */}
            <div className="p-4 sm:p-5 bg-slate-950 text-white border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  {/* Like Button */}
                  <button
                    type="button"
                    onClick={(e) =>
                      toggleLike(e, currentLightboxPhoto.id)
                    }
                    className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-white hover:text-rose-400 transition-colors focus:outline-none cursor-pointer"
                  >
                    <Heart
                      className={`w-5 h-5 ${
                        likedPhotoIds.has(currentLightboxPhoto.id)
                          ? 'fill-rose-500 text-rose-500'
                          : 'text-white fill-transparent'
                      }`}
                    />
                    <span>
                      {currentLightboxPhoto.likes +
                        (likedPhotoIds.has(currentLightboxPhoto.id)
                          ? 1
                          : 0)}{' '}
                      Likes
                    </span>
                  </button>

                  {/* Comments Info */}
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-400 font-medium">
                    <MessageCircle className="w-5 h-5" />
                    <span>{currentLightboxPhoto.comments} Comments</span>
                  </div>

                  {/* Share Action */}
                  <button
                    type="button"
                    onClick={(e) =>
                      handleShare(e, currentLightboxPhoto)
                    }
                    className="flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedShareId === currentLightboxPhoto.id ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-400">Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4" />
                        <span>Share</span>
                      </>
                    )}
                  </button>
                </div>

                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#E5A83B] px-2.5 py-0.5 rounded-full bg-white/10">
                  {currentLightboxPhoto.category}
                </span>
              </div>

              {/* Title & Description */}
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  {currentLightboxPhoto.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 font-normal leading-relaxed mt-0.5">
                  {currentLightboxPhoto.description}
                </p>
              </div>

              {/* Bottom Thumbnail Strip for Fast Navigation */}
              <div className="pt-2 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {filteredPhotos.map((thumb, tIdx) => (
                  <button
                    key={thumb.id}
                    type="button"
                    onClick={() => setLightboxIndex(tIdx)}
                    className={`relative w-12 h-12 rounded-lg overflow-hidden shrink-0 transition-all cursor-pointer ${
                      tIdx === lightboxIndex
                        ? 'ring-2 ring-[#E5A83B] scale-105 opacity-100'
                        : 'opacity-40 hover:opacity-80'
                    }`}
                  >
                    <Image
                      src={thumb.imageUrl}
                      alt={thumb.title}
                      fill
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const StudentLifeSection: React.FC = () => {
  return (
    <section id="gallery" className="py-20 lg:py-28 bg-[#F9FBFA] border-t border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <StudentLifeGallery />
      </div>
    </section>
  );
};
