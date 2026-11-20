'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Phone,
  Mail,
  MapPin,
  Search,
  ChevronDown,
  Menu,
  X,
  Lock,
  ArrowRight,
} from 'lucide-react';
import { Button } from '../ui/button';
import { useAdmissionStatus } from '@/lib/admissions';

export interface PublicHeaderProps {
  currentLang?: 'en' | 'am';
  onLanguageChange?: (lang: 'en' | 'am') => void;
}

interface DropdownLink {
  labelEn: string;
  labelAm: string;
  href: string;
}

interface NavItem {
  id: string;
  labelEn: string;
  labelAm: string;
  href: string;
  dropdown?: DropdownLink[];
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'home',
    labelEn: 'HOME',
    labelAm: 'ዋና ገጽ',
    href: '/',
  },
  {
    id: 'about',
    labelEn: 'ABOUT US',
    labelAm: 'ስለ እኛ',
    href: '#about',
  },
  {
    id: 'academics',
    labelEn: 'ACADEMICS',
    labelAm: 'አካዳሚክስ',
    href: '#academics',
    dropdown: [
      {
        labelEn: 'National Curriculum (Grades 9–12)',
        labelAm: 'ብሔራዊ ስርአተ-ትምህርት (9–12ኛ ክፍል)',
        href: '#academics',
      },
      {
        labelEn: 'Natural Science STEM Stream',
        labelAm: 'የተፈጥሮ ሳይንስ ዘርፍ',
        href: '#academics',
      },
      {
        labelEn: 'Social Science Stream',
        labelAm: 'የማህበራዊ ሳይንስ ዘርፍ',
        href: '#academics',
      },
    ],
  },
  {
    id: 'facilities',
    labelEn: 'FACILITIES',
    labelAm: 'ግብዓቶችና ክፍሎች',
    href: '#facilities',
    dropdown: [
      {
        labelEn: 'Smart Classrooms',
        labelAm: 'ስማርት የመማሪያ ክፍሎች',
        href: '#facilities',
      },
      {
        labelEn: 'Science Laboratories',
        labelAm: 'የሳይንስ ቤተ-ሙከራዎች',
        href: '#facilities',
      },
      {
        labelEn: 'Modern Library',
        labelAm: 'ዘመናዊ ቤተ-መጽሐፍት',
        href: '#facilities',
      },
      {
        labelEn: 'Safe Transport Fleet',
        labelAm: 'አስተማማኝ የተማሪዎች ትራንስፖርት',
        href: '#facilities',
      },
    ],
  },
  {
    id: 'announcements',
    labelEn: 'ANNOUNCEMENTS',
    labelAm: 'ማስታወቂያዎች',
    href: '#announcements',
    dropdown: [
      {
        labelEn: 'Official Notices & Bulletins',
        labelAm: 'ኦፊሴላዊ ማስታወቂያዎች',
        href: '#announcements',
      },
      {
        labelEn: 'Admissions Announcements',
        labelAm: 'የምዝገባ ማስታወቂያዎች',
        href: '#admissions-callout',
      },
      {
        labelEn: 'Academic Calendar & Terms',
        labelAm: 'የትምህርት ዘመን ካላንደር',
        href: '#announcements',
      },
    ],
  },
  {
    id: 'gallery',
    labelEn: 'GALLERY',
    labelAm: 'ፎቶ ጋለሪ',
    href: '#gallery',
  },
  {
    id: 'contact',
    labelEn: 'CONTACT',
    labelAm: 'አድራሻ',
    href: '#contact',
  },
];

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  currentLang = 'en',
  onLanguageChange,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);

  // Active page & hover tracking for the dynamic sliding indicator
  const [activeNavId, setActiveNavId] = useState<string>('home');
  const [hoveredNavId, setHoveredNavId] = useState<string | null>(null);

  // Measured indicator coordinates
  const navContainerRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());

  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
    opacity: number;
  }>({
    left: 0,
    width: 0,
    opacity: 0,
  });

  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  // Position calculation helper for the sliding underline
  const updateIndicatorPosition = useCallback((targetId: string | null) => {
    if (!targetId || !navContainerRef.current) return;
    const navEl = navContainerRef.current;
    const itemEl = itemRefs.current.get(targetId);

    if (itemEl && navEl) {
      const navRect = navEl.getBoundingClientRect();
      const itemRect = itemEl.getBoundingClientRect();
      setIndicatorStyle({
        left: itemRect.left - navRect.left,
        width: itemRect.width,
        opacity: 1,
      });
    }
  }, []);

  // Sync indicator on mount, resize, and state changes
  useEffect(() => {
    const currentTarget = hoveredNavId || activeNavId;
    updateIndicatorPosition(currentTarget);

    const handleResize = () => {
      updateIndicatorPosition(hoveredNavId || activeNavId);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [hoveredNavId, activeNavId, updateIndicatorPosition]);

  // Keep activeNavId in sync if hash changes
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '');
      if (!hash) {
        setActiveNavId('home');
      } else {
        const found = NAV_ITEMS.find((item) => item.href === `#${hash}`);
        if (found) {
          setActiveNavId(found.id);
        }
      }
    };

    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleItemHover = (id: string) => {
    setHoveredNavId(id);
    updateIndicatorPosition(id);
  };

  const handleNavMouseLeave = () => {
    setHoveredNavId(null);
    setActiveDropdown(null);
    updateIndicatorPosition(activeNavId);
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-white font-sans shadow-sm">
      {/* 1. TOP UTILITY STRIP (Dark Emerald #0C3B2E) */}
      <div className="bg-[#0C3B2E] text-white text-xs py-2 px-4 sm:px-6 lg:px-8 border-b border-emerald-900/40 hidden md:block">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Contact Details Left: Phone, Email, Location with Attractive Circular Micro-Icons */}
          <div className="flex items-center space-x-6 text-emerald-100 text-[11.5px] font-medium tracking-wide">
            {/* Phone */}
            <a
              href="tel:+251912344908"
              className="flex items-center gap-2 hover:text-[#E5A93C] transition-colors duration-200 group"
            >
              <div className="w-5 h-5 rounded-full bg-emerald-900/70 border border-emerald-700/50 flex items-center justify-center text-[#E5A93C] group-hover:bg-[#E5A93C] group-hover:text-[#0C3B2E] transition-all">
                <Phone className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span className="font-sans font-medium tracking-normal">+251 912 344 908</span>
            </a>

            <span className="text-emerald-700/60 select-none">•</span>

            {/* Email */}
            <a
              href="mailto:info@mafedschool.edu.et"
              className="flex items-center gap-2 hover:text-[#E5A93C] transition-colors duration-200 group"
            >
              <div className="w-5 h-5 rounded-full bg-emerald-900/70 border border-emerald-700/50 flex items-center justify-center text-[#E5A93C] group-hover:bg-[#E5A93C] group-hover:text-[#0C3B2E] transition-all">
                <Mail className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span className="font-sans font-medium tracking-normal">info@mafedschool.edu.et</span>
            </a>

            <span className="text-emerald-700/60 select-none">•</span>

            {/* Location */}
            <div className="flex items-center gap-2 text-emerald-200">
              <div className="w-5 h-5 rounded-full bg-emerald-900/70 border border-emerald-700/50 flex items-center justify-center text-[#E5A93C]">
                <MapPin className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span className="font-sans font-medium tracking-normal">Bole Sub-City, Addis Ababa, Ethiopia</span>
            </div>
          </div>

          {/* Utility Links Right: Career | Alumni | News & Events | Language Switcher | Admissions Status */}
          <div className="flex items-center space-x-4 text-[11.5px] font-medium">
            <a
              href="#about"
              className="text-emerald-200 hover:text-[#E5A93C] transition-colors duration-200"
            >
              Career
            </a>
            <span className="text-emerald-700/60 select-none">|</span>
            <a
              href="#about"
              className="text-emerald-200 hover:text-[#E5A93C] transition-colors duration-200"
            >
              Alumni
            </a>
            <span className="text-emerald-700/60 select-none">|</span>
            <a
              href="#announcements"
              className="text-emerald-200 hover:text-[#E5A93C] transition-colors duration-200"
            >
              News &amp; Events
            </a>

            {/* Bilingual Language Switcher */}
            <div className="flex items-center border border-emerald-700/60 rounded-full px-1.5 py-0.5 text-[10px] bg-emerald-900/40">
              <button
                type="button"
                onClick={() => onLanguageChange?.('en')}
                className={`px-1.5 py-0.5 rounded-full font-bold transition-all ${
                  currentLang === 'en'
                    ? 'bg-[#E5A93C] text-[#0C3B2E]'
                    : 'text-emerald-200 hover:text-white'
                }`}
                aria-label="Switch to English"
              >
                EN
              </button>
              <span className="text-emerald-600 px-0.5 select-none">/</span>
              <button
                type="button"
                onClick={() => onLanguageChange?.('am')}
                className={`px-1.5 py-0.5 rounded-full font-bold transition-all ${
                  currentLang === 'am'
                    ? 'bg-[#E5A93C] text-[#0C3B2E]'
                    : 'text-emerald-200 hover:text-white'
                }`}
                aria-label="Switch to Amharic"
              >
                አማ
              </button>
            </div>

            {/* Dynamic Admission CTA Badge */}
            <div className="ml-1">
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center gap-1.5 bg-[#E5A93C] hover:bg-[#d99b26] text-[#0C3B2E] font-extrabold text-[10.5px] uppercase tracking-wider px-3 py-1 rounded-full shadow-sm transition-all hover:scale-105"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0C3B2E] animate-pulse" />
                  <span>ADMISSIONS OPEN</span>
                </Link>
              ) : (
                <div className="inline-flex items-center gap-1 bg-white/10 text-amber-200 border border-amber-300/30 font-semibold text-[10.5px] uppercase tracking-wider px-2.5 py-0.5 rounded-full select-none">
                  <Lock className="w-2.5 h-2.5 text-amber-300" />
                  <span>ADMISSIONS CLOSED</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN NAVBAR - Strictly Organized Row (Far Left: Logo, Center: Nav, Far Right: Login) */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[78px] gap-4">
          {/* FAR LEFT: School Logo & Crest Emblem */}
          <Link
            href="/"
            onClick={() => {
              setActiveNavId('home');
              updateIndicatorPosition('home');
            }}
            className="flex items-center gap-3 shrink-0 group focus:outline-none"
            aria-label="MAFED Academy Home"
          >
            <div className="w-11 h-12 relative flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105">
              <Image
                src="/images/mafed-crest.png"
                alt="MAFED Academy Crest"
                width={44}
                height={48}
                className="object-contain"
                priority
              />
            </div>
            <div className="flex flex-col justify-center">
              <span className="text-[25px] font-serif font-black tracking-wider text-[#0C3B2E] leading-none">
                MAFED
              </span>
              <span className="text-[10px] font-extrabold uppercase tracking-[0.28em] text-slate-800 leading-tight mt-0.5">
                ACADEMY
              </span>
              <span className="text-[8px] font-semibold uppercase tracking-[0.16em] text-slate-400 leading-none mt-0.5">
                ADDIS ABABA • EXCELLENCE &amp; ETHICS
              </span>
            </div>
          </Link>

          {/* CENTER: Navigation Links with Dynamic Sliding Indicator */}
          <nav
            ref={navContainerRef}
            onMouseLeave={handleNavMouseLeave}
            className="hidden lg:flex items-center space-x-6 xl:space-x-7 text-[12.5px] font-bold tracking-wider text-slate-700 uppercase whitespace-nowrap relative h-full"
            aria-label="Main Navigation"
          >
            {/* Smooth Dynamic Horizontal Underline Indicator */}
            <span
              className="absolute bottom-4 h-[2.5px] bg-[#0C3B2E] rounded-full transition-all duration-300 ease-out pointer-events-none"
              style={{
                left: `${indicatorStyle.left}px`,
                width: `${indicatorStyle.width}px`,
                opacity: indicatorStyle.opacity,
              }}
            />

            {NAV_ITEMS.map((item) => {
              const isCurrentActive = activeNavId === item.id;
              const isCurrentHovered = hoveredNavId === item.id;
              const isHighlighted = isCurrentHovered || (isCurrentActive && !hoveredNavId);
              const label = currentLang === 'am' ? item.labelAm : item.labelEn;

              // Items with dropdown
              if (item.dropdown && item.dropdown.length > 0) {
                const isDropdownOpen = activeDropdown === item.id;
                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      if (el) itemRefs.current.set(item.id, el);
                    }}
                    onMouseEnter={() => {
                      handleItemHover(item.id);
                      setActiveDropdown(item.id);
                    }}
                    onMouseLeave={() => {
                      setActiveDropdown(null);
                    }}
                    className="relative flex items-center h-full group"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNavId(item.id);
                        updateIndicatorPosition(item.id);
                      }}
                      className={`flex items-center gap-1 py-1 font-bold tracking-wider transition-colors duration-200 cursor-pointer focus:outline-none ${
                        isHighlighted ? 'text-[#0C3B2E]' : 'text-slate-700 hover:text-[#0C3B2E]'
                      }`}
                    >
                      <span>{label}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isDropdownOpen
                            ? 'rotate-180 text-[#0C3B2E]'
                            : 'text-slate-400 group-hover:text-[#0C3B2E]'
                        }`}
                      />
                    </button>

                    {/* Attractive Dropdown Menu */}
                    {isDropdownOpen && (
                      <div className="absolute top-[68px] left-0 w-64 bg-white rounded-xl shadow-xl shadow-slate-900/10 border border-slate-100 py-2.5 px-1.5 z-50 normal-case animate-in fade-in slide-in-from-top-2 duration-200">
                        {item.dropdown.map((sub, sIdx) => {
                          const subLabel = currentLang === 'am' ? sub.labelAm : sub.labelEn;
                          return (
                            <a
                              key={sIdx}
                              href={sub.href}
                              onClick={() => {
                                setActiveNavId(item.id);
                                setActiveDropdown(null);
                              }}
                              className="flex items-center justify-between px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:text-[#0C3B2E] hover:bg-emerald-50/70 transition-all group/sub"
                            >
                              <span>{subLabel}</span>
                              <ArrowRight className="w-3 h-3 text-emerald-600 opacity-0 -translate-x-1 group-hover/sub:opacity-100 group-hover/sub:translate-x-0 transition-all" />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              // Normal single links (HOME, ABOUT US, GALLERY, CONTACT)
              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    if (el) itemRefs.current.set(item.id, el);
                  }}
                  onMouseEnter={() => handleItemHover(item.id)}
                  className="flex items-center h-full"
                >
                  {item.href.startsWith('/') ? (
                    <Link
                      href={item.href}
                      onClick={() => {
                        setActiveNavId(item.id);
                        updateIndicatorPosition(item.id);
                      }}
                      className={`py-1 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${
                        isHighlighted ? 'text-[#0C3B2E]' : 'text-slate-700 hover:text-[#0C3B2E]'
                      }`}
                    >
                      {label}
                    </Link>
                  ) : (
                    <a
                      href={item.href}
                      onClick={() => {
                        setActiveNavId(item.id);
                        updateIndicatorPosition(item.id);
                      }}
                      className={`py-1 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${
                        isHighlighted ? 'text-[#0C3B2E]' : 'text-slate-700 hover:text-[#0C3B2E]'
                      }`}
                    >
                      {label}
                    </a>
                  )}
                </div>
              );
            })}
          </nav>

          {/* FAR RIGHT: Search Toggle + Modern Eye-Catching Login Button */}
          <div className="hidden lg:flex items-center space-x-3.5 shrink-0">
            {/* Search Icon Button */}
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="w-9 h-9 rounded-full text-slate-600 hover:text-[#0C3B2E] hover:bg-slate-100 flex items-center justify-center transition-all focus:outline-none"
              aria-label="Search"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Modern, Eye-Catching Login Button */}
            <Link
              href="/login"
              className="group relative inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#0C3B2E] to-[#15543D] text-white text-xs font-extrabold uppercase tracking-wider shadow-md hover:shadow-lg hover:shadow-emerald-950/20 transition-all duration-300 hover:scale-[1.03] active:scale-[0.98] border border-emerald-800/40 cursor-pointer"
            >
              <div className="w-5 h-5 rounded-full bg-[#E5A93C] text-[#0C3B2E] flex items-center justify-center transition-transform duration-300 group-hover:rotate-12">
                <Lock className="w-2.5 h-2.5 stroke-[2.5]" />
              </div>
              <span className="font-sans tracking-widest group-hover:text-amber-200 transition-colors">
                {currentLang === 'am' ? 'ግባ' : 'LOGIN'}
              </span>
            </Link>
          </div>

          {/* Mobile Right Controls: Modern Login Pill & Hamburger Menu */}
          <div className="flex lg:hidden items-center space-x-2 shrink-0">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0C3B2E] text-white text-xs font-bold uppercase tracking-wider shadow-sm hover:bg-[#07241C] transition-colors"
            >
              <Lock className="w-3 h-3 text-[#E5A93C]" />
              <span>LOGIN</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-700 hover:text-[#0C3B2E] hover:bg-slate-100 focus:outline-none transition-colors"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* 3. SEARCH DROPDOWN DRAWER */}
      {searchOpen && (
        <div className="border-t border-slate-100 bg-slate-50 py-3.5 px-4 sm:px-6 lg:px-8 animate-in fade-in duration-150">
          <div className="max-w-2xl mx-auto flex items-center gap-3">
            <Search className="w-4 h-4 text-emerald-800 shrink-0" />
            <input
              type="text"
              placeholder="Search programs, admissions, faculty, or announcements..."
              className="w-full bg-transparent border-none text-xs focus:ring-0 focus:outline-none text-slate-800 placeholder:text-slate-400"
              autoFocus
            />
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="text-slate-400 hover:text-slate-700 text-xs font-semibold px-2 py-1 rounded hover:bg-slate-200/60 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* 4. RESPONSIVE MOBILE MENU DRAWER */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-5 pt-4 pb-6 space-y-4 shadow-2xl animate-in slide-in-from-top-2 duration-200">
          {/* Navigation Links */}
          <nav className="flex flex-col space-y-1 font-semibold text-sm text-slate-800">
            {NAV_ITEMS.map((item) => {
              const label = currentLang === 'am' ? item.labelAm : item.labelEn;
              const isSelected = activeNavId === item.id;
              return (
                <div key={item.id} className="border-b border-slate-100/80 last:border-none">
                  {item.href.startsWith('/') ? (
                    <Link
                      href={item.href}
                      onClick={() => {
                        setActiveNavId(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`block py-2.5 transition-colors ${
                        isSelected
                          ? 'text-[#0C3B2E] font-bold pl-2 border-l-2 border-[#0C3B2E]'
                          : 'hover:text-[#0C3B2E]'
                      }`}
                    >
                      {label}
                    </Link>
                  ) : (
                    <a
                      href={item.href}
                      onClick={() => {
                        setActiveNavId(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`block py-2.5 transition-colors uppercase ${
                        isSelected
                          ? 'text-[#0C3B2E] font-bold pl-2 border-l-2 border-[#0C3B2E]'
                          : 'hover:text-[#0C3B2E]'
                      }`}
                    >
                      {label}
                    </a>
                  )}

                  {/* Sub-items for mobile */}
                  {item.dropdown && (
                    <div className="pl-4 pb-2 space-y-1">
                      {item.dropdown.map((sub, subIdx) => {
                        const subLabel = currentLang === 'am' ? sub.labelAm : sub.labelEn;
                        return (
                          <a
                            key={subIdx}
                            href={sub.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className="block py-1 text-xs text-slate-500 hover:text-[#0C3B2E]"
                          >
                            • {subLabel}
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Action CTAs in Mobile Menu */}
          <div className="pt-2 border-t border-slate-100 flex flex-col space-y-2.5">
            {isAdmissionOpen ? (
              <Link href="/admissions/apply" onClick={() => setMobileMenuOpen(false)}>
                <Button variant="gold" className="w-full text-xs font-bold uppercase tracking-wider py-2.5">
                  Apply for Admission 2025–2026
                </Button>
              </Link>
            ) : (
              <div className="px-3 py-2 text-center text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-900 rounded-md">
                ADMISSIONS CLOSED
              </div>
            )}
            <Link href="/login" onClick={() => setMobileMenuOpen(false)}>
              <Button
                variant="primary"
                className="w-full text-xs font-bold uppercase tracking-wider py-2.5 bg-gradient-to-r from-[#0C3B2E] to-[#15543D] text-white"
              >
                Login to Portal
              </Button>
            </Link>
          </div>

          {/* Mobile Quick Contact Card */}
          <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 space-y-2 bg-slate-50 p-3 rounded-lg">
            <a
              href="tel:+251912344908"
              className="flex items-center gap-2 text-slate-700 hover:text-[#0C3B2E]"
            >
              <Phone className="w-3.5 h-3.5 text-[#0C3B2E]" />
              <span>+251 912 344 908</span>
            </a>
            <a
              href="mailto:info@mafedschool.edu.et"
              className="flex items-center gap-2 text-slate-700 hover:text-[#0C3B2E]"
            >
              <Mail className="w-3.5 h-3.5 text-[#0C3B2E]" />
              <span>info@mafedschool.edu.et</span>
            </a>
            <div className="flex items-center gap-2 text-slate-600">
              <MapPin className="w-3.5 h-3.5 text-[#0C3B2E] shrink-0" />
              <span>Bole Sub-City, Addis Ababa, Ethiopia</span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
