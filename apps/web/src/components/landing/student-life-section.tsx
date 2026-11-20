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
  Compass,
  Layers,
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
  featured?: boolean;
}

const ALL_GALLERY_PHOTOS: GalleryPhoto[] = [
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
    featured: true, // Featured 2x2 anchor in Instagram explore layout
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
    featured: true, // Featured wide card in explore layout
  },
  {
    id: 'photo-06',
    category: 'Graduation & Honors',
    title: 'Championship Trophies & Science Honors',
    description:
      'Outstanding student champions holding golden first-place trophies and awards in science, mathematics, and regional academic tournaments.',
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

const CATEGORIES = [
  'All Photos',
  'Students',
  'School Events',
  'Campus Life',
  'Classrooms & Labs',
  'Graduation & Honors',
  'Extracurricular',
] as const;

type CategoryType = (typeof CATEGORIES)[number];

export const StudentLifeGallery: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>('All Photos');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [likedPhotoIds, setLikedPhotoIds] = useState<Set<string>>(new Set());
  const [copiedShare, setCopiedShare] = useState(false);

  // Filtered photos based on active category
  const filteredPhotos =
    selectedCategory === 'All Photos'
      ? ALL_GALLERY_PHOTOS
      : ALL_GALLERY_PHOTOS.filter((p) => p.category === selectedCategory);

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
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      } catch {
        // Fallback
      }
    }
  };

  return (
    <div className="space-y-8 lg:space-y-10">
      {/* 1. Header with Instagram Branding Accent */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-900/5 border border-emerald-900/10 text-[#0B3A2C] mb-3">
            <Camera className="w-3.5 h-3.5 text-[#D48B38]" />
            <span className="text-[11px] font-black uppercase tracking-[0.25em] text-[#D48B38]">
              STUDENT LIFE GALLERY
            </span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif font-black text-[#0B3A2C] tracking-tight leading-tight">
            Learning Beyond Classrooms
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600 font-sans max-w-2xl leading-relaxed">
            An interactive visual diary celebrating student fellowship, academic merit, national heritage, and dynamic campus vitality at MAFED Academy.
          </p>
        </div>

        {/* View Full Gallery / Lightbox Quick Launch */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B3A2C] hover:bg-[#07241C] text-white text-xs font-bold uppercase tracking-wider transition-all shadow-md hover:shadow-lg cursor-pointer"
            aria-label="Open Full-Screen Photo Gallery"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#E5A83B]" />
            <span>Open Lightbox</span>
          </button>
        </div>
      </div>

      {/* 2. Instagram Category Filter Tabs */}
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
              onClick={() => {
                setSelectedCategory(cat);
                setHoveredId(null);
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all duration-300 cursor-pointer ${
                isActive
                  ? 'bg-[#0B3A2C] text-white shadow-md ring-2 ring-[#0B3A2C]/20'
                  : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80 hover:text-slate-900'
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

      {/* 3. Instagram-Style Compact Explore Grid with Coordinated Hover Expansion */}
      <div
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5 relative"
        onMouseLeave={() => setHoveredId(null)}
      >
        {filteredPhotos.map((photo, index) => {
          const isHovered = hoveredId === photo.id;
          const hasAnotherHovered = hoveredId !== null && !isHovered;
          const isLiked = likedPhotoIds.has(photo.id);
          const likeCount = photo.likes + (isLiked ? 1 : 0);

          // Strategic Instagram Explore sizing:
          // In "All Photos" mode, first photo spans 2 cols & 2 rows (classic Instagram explore hero tile),
          // photo 5 spans 2 cols.
          const isFeaturedHero = selectedCategory === 'All Photos' && index === 0;
          const isFeaturedWide = selectedCategory === 'All Photos' && index === 4;

          const spanClasses = isFeaturedHero
            ? 'col-span-2 row-span-2 aspect-square sm:aspect-square'
            : isFeaturedWide
            ? 'col-span-2 aspect-[16/9]'
            : 'aspect-square';

          return (
            <div
              key={photo.id}
              onMouseEnter={() => setHoveredId(photo.id)}
              onClick={() => setLightboxIndex(index)}
              className={`group relative rounded-2xl overflow-hidden cursor-pointer select-none transition-all duration-400 ease-out ${spanClasses} ${
                isHovered
                  ? 'z-30 scale-[1.06] sm:scale-[1.10] shadow-2xl shadow-black/50 ring-2 sm:ring-4 ring-[#E5A83B]'
                  : hasAnotherHovered
                  ? 'z-10 scale-[0.97] opacity-80 filter brightness-90'
                  : 'z-10 scale-100 opacity-100 shadow-sm hover:shadow-md'
              }`}
            >
              {/* Image with subtle zoom on card hover */}
              <Image
                src={photo.imageUrl}
                alt={photo.title}
                fill
                className={`object-cover object-center transition-transform duration-700 ease-out ${
                  isHovered ? 'scale-110' : 'scale-100'
                }`}
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                priority={index < 4}
              />

              {/* Normal State Step Badge (Top Left Corner) */}
              {photo.step && !isHovered && (
                <div className="absolute top-2.5 left-2.5 z-20 px-2 py-0.5 rounded-md bg-[#0B3A2C]/90 backdrop-blur-sm text-[10px] font-black uppercase tracking-wider text-white shadow-sm border border-white/20 flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5 text-[#E5A83B]" />
                  <span>{photo.step}</span>
                </div>
              )}

              {/* Instagram Subtle Vignette always on to ensure photo depth */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/10 pointer-events-none" />

              {/* Instagram Interactive Dark Overlay on Hover */}
              <div
                className={`absolute inset-0 bg-black/75 backdrop-blur-[2px] p-4 sm:p-5 flex flex-col justify-between text-white transition-all duration-300 ${
                  isHovered ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                {/* Top Row: Category Tag & Heart */}
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md text-[10px] font-black uppercase tracking-wider text-[#E5A83B] border border-white/20">
                    {photo.category}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => toggleLike(e, photo.id)}
                    className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-transform hover:scale-110 focus:outline-none"
                    aria-label="Like photo"
                  >
                    <Heart
                      className={`w-4 h-4 transition-colors ${
                        isLiked
                          ? 'fill-rose-500 text-rose-500'
                          : 'text-white fill-transparent'
                      }`}
                    />
                  </button>
                </div>

                {/* Center Row: Instagram Like & Comment Stats */}
                <div className="flex items-center justify-center gap-6 my-auto text-white">
                  <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm">
                    <Heart
                      className={`w-4 h-4 ${
                        isLiked
                          ? 'fill-rose-500 text-rose-500'
                          : 'fill-white text-white'
                      }`}
                    />
                    <span>{likeCount}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm">
                    <MessageCircle className="w-4 h-4 fill-white text-white" />
                    <span>{photo.comments}</span>
                  </div>
                </div>

                {/* Bottom Row: Title, Description, and Story Prompt */}
                <div className="space-y-1 text-left">
                  <h3 className="text-xs sm:text-sm font-bold text-white tracking-tight leading-snug line-clamp-1">
                    {photo.title}
                  </h3>
                  <p className="text-[11px] text-slate-300 font-sans line-clamp-2 leading-tight">
                    {photo.description}
                  </p>
                  <div className="pt-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#E5A83B]">
                    <span>View Story</span>
                    <Maximize2 className="w-2.5 h-2.5" />
                  </div>
                </div>
              </div>

              {/* Mobile Persistent Title Overlay (since touch devices don't hover) */}
              <div className="sm:hidden absolute bottom-0 inset-x-0 p-2 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none">
                <span className="text-[9px] font-bold uppercase tracking-wider text-[#E5A83B] block">
                  {photo.category}
                </span>
                <p className="text-[11px] font-bold text-white truncate">
                  {photo.title}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Full-Screen Instagram-Inspired Interactive Lightbox */}
      {lightboxIndex !== null && filteredPhotos[lightboxIndex] && (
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

          {/* Main Modal Card (Instagram Post Format) */}
          <div
            className="relative max-w-4xl w-full max-h-[92vh] flex flex-col bg-slate-950 rounded-3xl overflow-hidden shadow-2xl border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Instagram Header */}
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
                {lightboxIndex + 1} / {filteredPhotos.length}
              </div>
            </div>

            {/* Central Photo Viewport */}
            <div className="relative w-full h-[52vh] sm:h-[62vh] bg-black">
              <Image
                src={filteredPhotos[lightboxIndex].imageUrl}
                alt={filteredPhotos[lightboxIndex].title}
                fill
                className="object-contain"
                sizes="(max-width: 1024px) 100vw, 85vw"
                priority
              />
            </div>

            {/* Instagram Bottom Action Bar & Narrative */}
            <div className="p-4 sm:p-5 bg-slate-950 text-white border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  {/* Like Button */}
                  <button
                    type="button"
                    onClick={(e) =>
                      toggleLike(e, filteredPhotos[lightboxIndex].id)
                    }
                    className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-white hover:text-rose-400 transition-colors focus:outline-none cursor-pointer"
                  >
                    <Heart
                      className={`w-5 h-5 ${
                        likedPhotoIds.has(filteredPhotos[lightboxIndex].id)
                          ? 'fill-rose-500 text-rose-500'
                          : 'text-white fill-transparent'
                      }`}
                    />
                    <span>
                      {filteredPhotos[lightboxIndex].likes +
                        (likedPhotoIds.has(filteredPhotos[lightboxIndex].id)
                          ? 1
                          : 0)}{' '}
                      Likes
                    </span>
                  </button>

                  {/* Comments Info */}
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-400 font-medium">
                    <MessageCircle className="w-5 h-5" />
                    <span>{filteredPhotos[lightboxIndex].comments} Comments</span>
                  </div>

                  {/* Share Action */}
                  <button
                    type="button"
                    onClick={(e) =>
                      handleShare(e, filteredPhotos[lightboxIndex])
                    }
                    className="flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedShare ? (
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
                  {filteredPhotos[lightboxIndex].category}
                </span>
              </div>

              {/* Title & Description */}
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  {filteredPhotos[lightboxIndex].title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 font-normal leading-relaxed mt-0.5">
                  {filteredPhotos[lightboxIndex].description}
                </p>
              </div>

              {/* Bottom Thumbnail Strip for Instant Navigation */}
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
