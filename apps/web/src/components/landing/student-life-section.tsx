'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  Grid,
  Layers,
  Camera,
  Send,
  Smile,
  Expand,
  Minimize2,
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

interface FloatingEmoji {
  id: number;
  emoji: string;
  x: number;
  y: number;
}

export const StudentLifeGallery: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>('All Photos');
  const [isHovered, setIsHovered] = useState(false);
  const [isTouchExpanded, setIsTouchExpanded] = useState(false);
  const [activeCardHover, setActiveCardHover] = useState<number | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [likedPhotoIds, setLikedPhotoIds] = useState<Set<string>>(new Set());
  const [copiedShare, setCopiedShare] = useState(false);
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmoji[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replySent, setReplySent] = useState(false);
  const [displayMode, setDisplayMode] = useState<'stack' | 'grid'>('stack');

  const filteredPhotos =
    selectedCategory === 'All Photos'
      ? ALL_GALLERY_PHOTOS
      : ALL_GALLERY_PHOTOS.filter((p) => p.category === selectedCategory);

  // Deck photos for the compressed one-pic stack (take up to 5 primary photos)
  const deckPhotos = filteredPhotos.slice(0, 5);

  const isExpanded = isHovered || isTouchExpanded;
  const currentLightboxPhoto =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < filteredPhotos.length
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
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      } catch {
        // Fallback
      }
    }
  };

  const spawnReaction = (emoji: string) => {
    const id = Date.now() + Math.random();
    const x = Math.random() * 80 - 40; // slight spread
    setFloatingEmojis((prev) => [...prev, { id, emoji, x, y: 0 }]);
    setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((item) => item.id !== id));
    }, 1400);
  };

  const handleReplySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setReplySent(true);
    setReplyText('');
    spawnReaction('❤️');
    setTimeout(() => setReplySent(false), 2400);
  };

  // Stack transforms configuration:
  // When COMPRESSED (idle):
  // They are tightly layered into ONE picture form with organic rounded corners peeking out behind.
  // When STRETCHED (hovered):
  // They smoothly glide outward across the stage in an attractive panoramic fan!
  const getDeckCardTransform = (index: number) => {
    if (!isExpanded) {
      // Compressed state: stacked into one organic composite picture
      switch (index) {
        case 0:
          return 'translate(0px, 0px) rotate(0deg) scale(1)';
        case 1:
          return 'translate(-14px, -12px) rotate(-7deg) scale(0.97)';
        case 2:
          return 'translate(16px, -10px) rotate(6deg) scale(0.95)';
        case 3:
          return 'translate(-10px, 14px) rotate(-4deg) scale(0.94)';
        case 4:
          return 'translate(14px, 12px) rotate(8deg) scale(0.92)';
        default:
          return 'translate(0px, 0px) rotate(0deg) scale(0.9)';
      }
    } else {
      // Stretched state: fan out smoothly across horizontal arc
      // Desktop / Tablet spread
      switch (index) {
        case 0:
          return 'translate(-330px, 0px) rotate(-8deg) scale(0.94)';
        case 1:
          return 'translate(-165px, -12px) rotate(-4deg) scale(0.98)';
        case 2:
          return 'translate(0px, -24px) rotate(0deg) scale(1.06)';
        case 3:
          return 'translate(165px, -12px) rotate(4deg) scale(0.98)';
        case 4:
          return 'translate(330px, 0px) rotate(8deg) scale(0.94)';
        default:
          return 'translate(0px, 0px) rotate(0deg) scale(1)';
      }
    }
  };

  const getDeckCardZIndex = (index: number) => {
    if (activeCardHover === index) return 50;
    if (!isExpanded) {
      return 30 - index * 5; // Top card highest
    } else {
      // When stretched: center card highest
      if (index === 2) return 35;
      if (index === 1 || index === 3) return 25;
      return 15;
    }
  };

  return (
    <div className="space-y-8 lg:space-y-10">
      {/* 1. Header with Mode Switcher & Category Filters */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-900/5 border border-emerald-900/10 text-[#0B3A2C] mb-3">
            <Sparkles className="w-3.5 h-3.5 text-[#D48B38]" />
            <span className="text-[11px] font-black uppercase tracking-[0.25em] text-[#D48B38]">
              INSTAGRAM STORY EXPERIENCE
            </span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-serif font-black text-[#0B3A2C] tracking-tight leading-tight">
            Learning Beyond Classrooms
          </h2>
          <p className="mt-2 text-sm sm:text-base text-slate-600 font-sans max-w-2xl leading-relaxed">
            All student life moments compressed into one interactive Instagram story form. Hover or tap the photo stack to smoothly stretch and reveal all memories.
          </p>
        </div>

        {/* View Mode Switcher: Story Deck vs Explore Grid */}
        <div className="flex items-center gap-2 bg-slate-100/90 p-1 rounded-2xl border border-slate-200 shrink-0 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setDisplayMode('stack')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
              displayMode === 'stack'
                ? 'bg-[#0B3A2C] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-[#E5A83B]" />
            <span>Story Stack</span>
          </button>
          <button
            type="button"
            onClick={() => setDisplayMode('grid')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
              displayMode === 'grid'
                ? 'bg-[#0B3A2C] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Grid className="w-3.5 h-3.5 text-[#E5A83B]" />
            <span>Explore Grid</span>
          </button>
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
              onClick={() => {
                setSelectedCategory(cat);
                setIsHovered(false);
                setIsTouchExpanded(false);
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

      {/* 3. MAIN DISPLAY: INSTAGRAM COMPRESSED STORY FORM WITH HOVER STRETCH ANIMATION */}
      {displayMode === 'stack' ? (
        <div className="relative w-full py-6 sm:py-10 flex flex-col items-center justify-center overflow-visible">
          {/* Outer Phone Mockup Device (Exact Instagram Experience from User Reference) */}
          <div
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => {
              setIsHovered(false);
              setActiveCardHover(null);
            }}
            onClick={() => setIsTouchExpanded(!isTouchExpanded)}
            className={`relative max-w-sm sm:max-w-md w-full bg-[#050807] rounded-[48px] sm:rounded-[56px] p-4 sm:p-5 border-4 sm:border-8 border-slate-900 shadow-2xl transition-all duration-500 select-none ${
              isExpanded ? 'shadow-emerald-950/40 ring-2 ring-[#E5A83B]/40' : ''
            }`}
          >
            {/* Top Phone Status Bar (Time, WiFi, Battery) */}
            <div className="px-5 pt-2 pb-3 flex items-center justify-between text-white text-xs font-semibold tracking-tight">
              <span>5:26</span>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-[10px] font-mono opacity-80">5G</span>
                <span className="w-5 h-2.5 rounded-sm border border-white/60 p-0.5 flex items-center">
                  <span className="w-full h-full bg-white rounded-2xs" />
                </span>
              </div>
            </div>

            {/* Instagram Story Top Action Bar (Close, Avatar, Grid Icon, Camera Icon) */}
            <div className="px-3 py-2 flex items-center justify-between text-white border-b border-white/10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsTouchExpanded(false);
                  setIsHovered(false);
                }}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Reset Story Stack"
              >
                <X className="w-4 h-4 text-white" />
              </button>

              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-[#0B3A2C] border border-[#E5A83B] flex items-center justify-center text-[10px] font-black text-[#E5A83B]">
                  M
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs font-bold text-white tracking-tight">
                    mafed.academy
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">2h</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDisplayMode('grid');
                  }}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
                  title="View as Grid"
                  aria-label="View as Grid"
                >
                  <Grid className="w-4 h-4 text-white" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxIndex(0);
                  }}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
                  title="Full Screen Lightbox"
                  aria-label="Full Screen Lightbox"
                >
                  <Camera className="w-4 h-4 text-white" />
                </button>
              </div>
            </div>

            {/* STAGE CONTAINER: The Compressed One-Pic Form with Hover Stretch Animation */}
            <div className="relative w-full h-[370px] sm:h-[410px] my-4 flex items-center justify-center overflow-visible">
              {/* Hover Instruction Pill */}
              <div
                className={`absolute top-2 z-40 px-3.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-[#E5A83B] text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all duration-300 pointer-events-none ${
                  isExpanded ? 'opacity-0 -translate-y-2' : 'opacity-100 translate-y-0'
                }`}
              >
                <Expand className="w-3 h-3 text-[#E5A83B] animate-pulse" />
                <span>Hover or Tap to Stretch Stack</span>
              </div>

              {/* Stack of Cards (Rendered with GPU-accelerated 3D transforms) */}
              <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
                {deckPhotos.map((photo, index) => {
                  const isTop = index === 0;
                  const isHoveredCard = activeCardHover === index;
                  const zIndex = getDeckCardZIndex(index);
                  const transform = getDeckCardTransform(index);
                  const isLiked = likedPhotoIds.has(photo.id);

                  return (
                    <div
                      key={photo.id}
                      onMouseEnter={(e) => {
                        e.stopPropagation();
                        setActiveCardHover(index);
                      }}
                      onMouseLeave={(e) => {
                        e.stopPropagation();
                        setActiveCardHover(null);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxIndex(index);
                      }}
                      style={{
                        zIndex,
                        transform,
                        transition:
                          'transform 550ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 400ms ease, opacity 400ms ease',
                      }}
                      className={`absolute inset-0 rounded-[32px] sm:rounded-[38px] overflow-hidden cursor-pointer shadow-2xl border-2 sm:border-3 ${
                        isHoveredCard
                          ? 'border-[#E5A83B] shadow-2xl shadow-black/80 scale-[1.08] sm:scale-[1.12]'
                          : isTop && !isExpanded
                          ? 'border-white/25 shadow-xl shadow-black/70'
                          : 'border-white/15 shadow-lg shadow-black/50'
                      }`}
                    >
                      {/* Photo Image */}
                      <Image
                        src={photo.imageUrl}
                        alt={photo.title}
                        fill
                        className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
                        sizes="(max-width: 640px) 80vw, 320px"
                        priority={index < 3}
                      />

                      {/* Subtle Vignette Overlay */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20 pointer-events-none" />

                      {/* Step Tag (when not hovered) */}
                      {photo.step && (
                        <div className="absolute top-3 left-3 z-20 px-2.5 py-0.5 rounded-md bg-[#0B3A2C]/90 backdrop-blur-sm text-[9px] font-black uppercase tracking-wider text-white border border-white/20 flex items-center gap-1 shadow-sm">
                          <Sparkles className="w-2.5 h-2.5 text-[#E5A83B]" />
                          <span>{photo.step}</span>
                        </div>
                      )}

                      {/* Card Content Overlay (Reveals on Hover / Expansion) */}
                      <div
                        className={`absolute inset-0 bg-black/65 backdrop-blur-[2px] p-4 flex flex-col justify-between text-white transition-opacity duration-300 ${
                          isExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded-full bg-white/20 text-[9px] font-black uppercase tracking-wider text-[#E5A83B]">
                            {photo.category}
                          </span>
                          <span className="text-[10px] font-bold text-white/90">
                            #{index + 1}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <h4 className="text-xs sm:text-sm font-bold text-white font-serif tracking-tight leading-snug line-clamp-2">
                            {photo.title}
                          </h4>
                          <p className="text-[10px] text-slate-300 line-clamp-2 leading-tight">
                            {photo.description}
                          </p>
                          <div className="pt-1 flex items-center justify-between text-[10px] text-emerald-200">
                            <span className="font-bold flex items-center gap-1">
                              <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                              {photo.likes + (isLiked ? 1 : 0)}
                            </span>
                            <span className="text-[#E5A83B] font-bold uppercase tracking-wider flex items-center gap-0.5">
                              <span>Full View</span>
                              <Maximize2 className="w-2.5 h-2.5" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Floating Animated Reaction Emojis Burst */}
              {floatingEmojis.map((item) => (
                <div
                  key={item.id}
                  style={{
                    transform: `translate(${item.x}px, -120px)`,
                    transition: 'all 1200ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="absolute bottom-16 pointer-events-none text-2xl sm:text-3xl animate-bounce z-50 select-none drop-shadow-lg"
                >
                  {item.emoji}
                </div>
              ))}
            </div>

            {/* FLOATING EMOJI REACTION BUTTONS (Matching Reference Image Exact Layout) */}
            <div className="relative pt-2 pb-3 flex flex-col items-center space-y-3">
              {/* Radial/Cluster Emoji Reaction Buttons */}
              <div className="flex items-center justify-center gap-2 sm:gap-3">
                {/* 😂 Joy */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    spawnReaction('😂');
                  }}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-lg flex items-center justify-center transition-transform hover:scale-125 active:scale-95 shadow-lg cursor-pointer focus:outline-none"
                  aria-label="React with laugh"
                >
                  😂
                </button>

                {/* ❤️ Love (Center Primary Heart) */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    spawnReaction('❤️');
                  }}
                  className="w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-gradient-to-tr from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 border-2 border-white/40 text-xl flex items-center justify-center transition-transform hover:scale-125 active:scale-95 shadow-xl cursor-pointer focus:outline-none ring-2 ring-rose-500/40"
                  aria-label="React with heart"
                >
                  ❤️
                </button>

                {/* 🌸 Flower */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    spawnReaction('🌸');
                  }}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-lg flex items-center justify-center transition-transform hover:scale-125 active:scale-95 shadow-lg cursor-pointer focus:outline-none"
                  aria-label="React with flower"
                >
                  🌸
                </button>

                {/* 🎓 Academic Excellence */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    spawnReaction('🎓');
                  }}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-lg flex items-center justify-center transition-transform hover:scale-125 active:scale-95 shadow-lg cursor-pointer focus:outline-none"
                  aria-label="React with graduation cap"
                >
                  🎓
                </button>

                {/* + More */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    spawnReaction('✨');
                  }}
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/20 text-white font-bold text-sm flex items-center justify-center transition-transform hover:scale-125 active:scale-95 shadow-lg cursor-pointer focus:outline-none"
                  aria-label="Add reaction"
                >
                  +
                </button>
              </div>

              {/* Author Handle & Timing */}
              <div className="flex items-center gap-1.5 text-slate-400 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E5A83B]" />
                <span>mafed.academy · Addis Ababa</span>
              </div>
            </div>

            {/* Bottom Story Interaction Input: "Reply to mafed.academy..." */}
            <form
              onSubmit={handleReplySubmit}
              onClick={(e) => e.stopPropagation()}
              className="mt-1 pt-3 border-t border-white/10 flex items-center gap-2"
            >
              <div className="flex-1 relative flex items-center">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    replySent ? 'Message sent to school!' : 'Reply to mafed.academy...'
                  }
                  className="w-full bg-white/10 border border-white/20 rounded-full px-4 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#E5A83B] focus:ring-1 focus:ring-[#E5A83B] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => spawnReaction('✨')}
                  className="absolute right-3 text-slate-400 hover:text-white transition-colors"
                  aria-label="Emoji shortcut"
                >
                  <Smile className="w-4 h-4" />
                </button>
              </div>

              <button
                type="submit"
                className="w-9 h-9 rounded-full bg-[#0B3A2C] hover:bg-[#07241C] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 border border-white/20 shadow-sm"
                aria-label="Send message"
              >
                <Send className="w-3.5 h-3.5 text-[#E5A83B]" />
              </button>
            </form>
          </div>

          {/* Quick Stretch Action Hint for Large Screens */}
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => setIsTouchExpanded(!isTouchExpanded)}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
            >
              {isExpanded ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-[#0B3A2C]" />
                  <span>Compress Stack Form</span>
                </>
              ) : (
                <>
                  <Expand className="w-3.5 h-3.5 text-[#D48B38]" />
                  <span>Stretch All Photos</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        /* ALTERNATIVE VIEW: Explore Grid for Full Collection Browsing */
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 animate-in fade-in duration-300">
          {filteredPhotos.map((photo, index) => {
            const isLiked = likedPhotoIds.has(photo.id);
            const likeCount = photo.likes + (isLiked ? 1 : 0);

            return (
              <div
                key={photo.id}
                onClick={() => setLightboxIndex(index)}
                className="group relative aspect-square rounded-2xl overflow-hidden cursor-pointer select-none bg-slate-900 shadow-sm hover:shadow-xl hover:scale-[1.04] transition-all duration-300"
              >
                <Image
                  src={photo.imageUrl}
                  alt={photo.title}
                  fill
                  className="object-cover object-center group-hover:scale-110 transition-transform duration-500"
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                />

                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity duration-300 p-4 flex flex-col justify-between text-white">
                  <span className="self-start px-2 py-0.5 rounded-full bg-white/20 text-[9px] font-black uppercase text-[#E5A83B]">
                    {photo.category}
                  </span>

                  <div className="flex items-center justify-center gap-4 text-white">
                    <span className="flex items-center gap-1 font-bold text-xs">
                      <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                      {likeCount}
                    </span>
                    <span className="flex items-center gap-1 font-bold text-xs">
                      <MessageCircle className="w-3.5 h-3.5 fill-white text-white" />
                      {photo.comments}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-white line-clamp-1">
                      {photo.title}
                    </h4>
                    <span className="text-[10px] text-[#E5A83B] font-bold uppercase tracking-wider block mt-0.5">
                      View Story
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Full-Screen Instagram Story Lightbox Modal */}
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

            {/* Instagram Bottom Action Bar & Narrative */}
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
