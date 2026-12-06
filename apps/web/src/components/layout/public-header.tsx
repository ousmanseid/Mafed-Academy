'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Clock,
  Mail,
  MapPin,
  Search,
  ChevronDown,
  Menu,
  X,
  Lock,
  ArrowRight,
} from 'lucide-react';
import { useAdmissionStatus } from '@/lib/admissions';
import { clearAllStudentState } from '@/lib/use-student-store';
import { clearAuthMeCache } from '@/lib/auth-me';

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
    href: '/gallery',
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

  // Authenticated User State & Profile Dropdown
  const [authUser, setAuthUser] = useState<{
    id: string;
    name: string;
    roleTitle: string;
    actorCode: string;
    dashboardUrl: string;
    avatarInitials: string;
  } | null>(null);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  useEffect(() => {
    const actorRouteMap: Record<string, string> = {
      'ACT-01': '/admin/super',
      'ACT-02': '/admin',
      'ACT-03': '/director',
      'ACT-04': '/registrar',
      'ACT-05': '/admissions/portal',
      'ACT-06': '/hr',
      'ACT-07': '/finance',
      'ACT-08': '/teacher',
      'ACT-09': '/teacher',
      'ACT-10': '/teacher',
      'ACT-11': '/student',
      'ACT-12': '/parent',
      'ACT-13': '/applicant',
      'ACT-14': '/it-support',
      'ACT-15': '/board',
    };

    const hydrateUser = (parsed: any) => {
      if (!parsed?.actorCode) return;
      const displayName = parsed.name || parsed.username || 'Authenticated User';
      const initials = displayName
        .split(' ')
        .filter(Boolean)
        .map((n: string) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

      setAuthUser({
        id: parsed.id || 'usr-session',
        name: displayName,
        roleTitle: parsed.roleTitle || 'Authorized Staff',
        actorCode: parsed.actorCode,
        dashboardUrl: parsed.dashboardUrl || actorRouteMap[parsed.actorCode] || '/dashboard',
        avatarInitials: initials || 'MA',
      });
    };

    try {
      const stored = localStorage.getItem('mafed_user_session');
      if (stored) {
        hydrateUser(JSON.parse(stored));
      }
    } catch {
      // Ignore malformed local state and verify with backend session below
    }

    let cancelled = false;
    fetch('/api/v1/auth/me', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.user?.actorCode) {
          hydrateUser(data.user);
          try {
            const displayName = data.user.name || data.user.username || 'Authenticated User';
            const initials = displayName
              .split(' ')
              .filter(Boolean)
              .map((n: string) => n[0])
              .join('')
              .toUpperCase()
              .slice(0, 2);
            localStorage.setItem(
              'mafed_user_session',
              JSON.stringify({
                id: data.user.id,
                username: data.user.username,
                name: displayName,
                email: data.user.email || '',
                actorCode: data.user.actorCode,
                roleTitle: data.user.roleTitle,
                avatarInitials: initials || 'MA',
                dashboardUrl: data.user.dashboardUrl,
              }),
            );
          } catch {}
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignOut = async () => {
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {}
    clearAuthMeCache();
    if (typeof window !== 'undefined') {
      localStorage.removeItem('mafed_user_session');
      localStorage.removeItem('mafed_saved_identifier');
      clearAllStudentState();
    }
    setAuthUser(null);
    setProfileDropdownOpen(false);
    window.location.href = '/login';
  };

  // Active page & hover tracking for the dynamic sliding indicator
  const [activeNavId, setActiveNavId] = useState<string>('home');
  const [hoveredNavId, setHoveredNavId] = useState<string | null>(null);

  // Container and item references for smooth underline measurement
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

  // Update underline on mount, state change, and resize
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
    <header className="sticky top-0 z-50 w-full bg-white font-sans shadow-xs">
      {/* 1. TOP UTILITY STRIP (Exact Reference: Deep Forest Green #082D22) */}
      <div className="bg-[#082D22] text-white text-xs py-2 px-4 sm:px-6 lg:px-8 border-b border-emerald-950/40 hidden md:block">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Contact Details Left: Email, Office Hours, Location with Amber Outline Icons */}
          <div className="flex items-center space-x-7 text-emerald-100 text-[12px] font-medium tracking-wide">
            {/* Primary Email */}
            <a
              href="mailto:mafedacademyteam@gmail.com"
              className="flex items-center gap-2 hover:text-[#E5A93C] transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-[#E5A93C] stroke-[2]" />
              <span className="text-white/95 font-sans font-medium">mafedacademyteam@gmail.com</span>
            </a>

            {/* Office Hours */}
            <div className="flex items-center gap-2 text-white/90 font-sans">
              <Clock className="w-3.5 h-3.5 text-[#E5A93C] stroke-[2]" />
              <span>Mon–Fri: 8:00 AM – 5:00 PM</span>
            </div>

            {/* Location */}
            <div className="flex items-center gap-2 text-white/95 font-sans font-medium">
              <MapPin className="w-3.5 h-3.5 text-[#E5A93C] stroke-[2]" />
              <span>Bole Bulbula &amp; Saris, Addis Ababa</span>
            </div>
          </div>

          {/* Utility Links Right: Career | News & Events | Login | ADMISSIONS OPEN */}
          <div className="flex items-center space-x-4 lg:space-x-5 text-[12px] font-medium">
            <a
              href="#about"
              className="text-white/90 hover:text-[#E5A93C] transition-colors"
            >
              Career
            </a>
            <span className="text-white/30 select-none">|</span>
            <a
              href="#announcements"
              className="text-white/90 hover:text-[#E5A93C] transition-colors"
            >
              News &amp; Events
            </a>
            <span className="text-white/30 select-none">|</span>
            {authUser ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer focus:outline-none border border-white/20"
                >
                  <div className="w-5 h-5 rounded-full bg-[#E5A93C] text-[#0C3B2E] font-bold text-[10px] flex items-center justify-center">
                    {authUser.avatarInitials}
                  </div>
                  <span className="text-[11px] font-bold max-w-[120px] truncate">{authUser.name}</span>
                  <ChevronDown className="w-3 h-3 text-[#E5A93C]" />
                </button>

                {profileDropdownOpen && (
                  <div className="absolute right-0 top-8 w-56 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-100 p-2 z-50 normal-case">
                    <div className="p-2 border-b border-slate-100">
                      <p className="font-bold text-xs text-slate-900 truncate">{authUser.name}</p>
                      <p className="text-[10px] text-slate-500 font-medium">{authUser.roleTitle}</p>
                    </div>
                    <div className="py-1">
                      <Link
                        href={authUser.dashboardUrl}
                        onClick={() => setProfileDropdownOpen(false)}
                        className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E] rounded-lg transition-colors"
                      >
                        <span>Workspace Dashboard</span>
                        <ArrowRight className="w-3 h-3 text-[#E5A93C]" />
                      </Link>
                      <Link
                        href={`${authUser.dashboardUrl}/profile`}
                        onClick={() => setProfileDropdownOpen(false)}
                        className="block px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E] rounded-lg transition-colors"
                      >
                        My Profile
                      </Link>
                    </div>
                    <div className="pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="w-full text-left px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/login"
                className="text-white hover:text-[#E5A93C] font-semibold transition-colors"
              >
                Login
              </Link>
            )}

            {/* Dynamic Admission CTA Button (Exact Golden Rounded Rectangle) */}
            <div className="ml-2">
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center bg-[#E5A93C] hover:bg-[#d49629] text-[#0C3B2E] font-bold text-[11px] uppercase tracking-wider px-3.5 py-1.5 rounded-sm shadow-xs transition-colors"
                >
                  <span>ADMISSIONS OPEN</span>
                </Link>
              ) : (
                <div className="inline-flex items-center bg-white/10 text-amber-200 border border-amber-300/30 font-semibold text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-sm select-none">
                  <Lock className="w-3 h-3 text-amber-300 mr-1" />
                  <span>ADMISSIONS CLOSED</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN NAVBAR - Pure White (Exact Alignment: Left Logo, Right Nav Links + Search) */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[82px] gap-6">
          {/* FAR LEFT: School Logo & Crest in Soft Card */}
          <Link
            href="/"
            onClick={() => {
              setActiveNavId('home');
              updateIndicatorPosition('home');
            }}
            className="flex items-center gap-3 shrink-0 group focus:outline-none"
            aria-label="MAFED Academy Home"
          >
            <div className="w-11 h-12 rounded-lg border border-slate-100 bg-white p-0.5 shadow-xs flex items-center justify-center shrink-0">
              <Image
                src="/images/mafed-crest.png"
                alt="MAFED Academy Crest"
                width={40}
                height={44}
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

          {/* RIGHT: Navigation Links with Dynamic Moving Underline + Search */}
          <div className="hidden lg:flex items-center space-x-6 xl:space-x-8">
            <nav
              ref={navContainerRef}
              onMouseLeave={handleNavMouseLeave}
              className="flex items-center space-x-6 xl:space-x-7 text-[12.5px] font-bold tracking-wider text-slate-700 uppercase whitespace-nowrap relative h-[82px]"
              aria-label="Main Navigation"
            >
              {/* Dynamic Sliding Underline Indicator */}
              <span
                className="absolute bottom-5 h-[2.5px] bg-[#0C3B2E] rounded-full transition-all duration-300 ease-out pointer-events-none"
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

                // Items with Dropdown (ACADEMICS, FACILITIES, ANNOUNCEMENTS)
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
                        className={`flex items-center gap-1 py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer focus:outline-none ${isHighlighted ? 'text-[#0C3B2E]' : 'text-slate-700 hover:text-[#0C3B2E]'
                          }`}
                      >
                        <span>{label}</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${isDropdownOpen
                            ? 'rotate-180 text-[#0C3B2E]'
                            : 'text-slate-400 group-hover:text-[#0C3B2E]'
                            }`}
                        />
                      </button>

                      {/* Dropdown Menu */}
                      {isDropdownOpen && (
                        <div className="absolute top-[72px] left-0 w-60 bg-white rounded-lg shadow-xl border border-slate-100 py-2 px-1 z-50 normal-case animate-in fade-in slide-in-from-top-1 duration-150">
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
                                className="block px-3 py-2 text-xs font-semibold text-slate-700 hover:text-[#0C3B2E] hover:bg-slate-50 rounded transition-colors"
                              >
                                {subLabel}
                              </a>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                // Normal Single Links (HOME, ABOUT US, GALLERY, CONTACT)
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
                        className={`py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${isHighlighted ? 'text-[#0C3B2E]' : 'text-slate-700 hover:text-[#0C3B2E]'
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
                        className={`py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${isHighlighted ? 'text-[#0C3B2E]' : 'text-slate-700 hover:text-[#0C3B2E]'
                          }`}
                      >
                        {label}
                      </a>
                    )}
                  </div>
                );
              })}
            </nav>

            {/* Search Icon on the Far Right */}
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="text-slate-600 hover:text-[#0C3B2E] p-1.5 transition-colors focus:outline-none cursor-pointer"
              aria-label="Search"
            >
              <Search className="w-4 h-4 stroke-[2.2]" />
            </button>
          </div>

          {/* Mobile Right Controls: Search & Hamburger Menu */}
          <div className="flex lg:hidden items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="p-2 text-slate-600 hover:text-[#0C3B2E] focus:outline-none"
              aria-label="Search"
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-slate-700 hover:text-[#0C3B2E] focus:outline-none"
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
        <div className="lg:hidden border-t border-slate-200 bg-white px-5 pt-4 pb-6 space-y-4 shadow-xl">
          <nav className="flex flex-col space-y-2 font-semibold text-sm text-slate-800">
            {NAV_ITEMS.map((item) => {
              const label = currentLang === 'am' ? item.labelAm : item.labelEn;
              const isSelected = activeNavId === item.id;
              return (
                <div key={item.id} className="border-b border-slate-100 pb-2">
                  {item.href.startsWith('/') ? (
                    <Link
                      href={item.href}
                      onClick={() => {
                        setActiveNavId(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`block py-1.5 transition-colors ${isSelected ? 'text-[#0C3B2E] font-bold' : 'hover:text-[#0C3B2E]'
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
                      className={`block py-1.5 transition-colors uppercase ${isSelected ? 'text-[#0C3B2E] font-bold' : 'hover:text-[#0C3B2E]'
                        }`}
                    >
                      {label}
                    </a>
                  )}

                  {/* Mobile Sub-Links */}
                  {item.dropdown && (
                    <div className="pl-3 pt-1 space-y-1">
                      {item.dropdown.map((sub, sIdx) => {
                        const subLabel = currentLang === 'am' ? sub.labelAm : sub.labelEn;
                        return (
                          <a
                            key={sIdx}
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

          {/* Quick Mobile Action Links */}
          <div className="pt-2 border-t border-slate-100 flex flex-col space-y-2">
            {authUser ? (
              <div className="space-y-2">
                <Link
                  href={authUser.dashboardUrl}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 text-xs font-bold uppercase tracking-wider bg-[#0C3B2E] text-white rounded block"
                >
                  Go to Dashboard ({authUser.name})
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full text-center py-2 text-xs font-bold text-red-600 bg-red-50 rounded block border border-red-200"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-2.5 text-xs font-bold uppercase tracking-wider bg-[#0C3B2E] text-white rounded"
              >
                Portal Login
              </Link>
            )}
            {isAdmissionOpen && (
              <Link
                href="/admissions/apply"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-2.5 text-xs font-bold uppercase tracking-wider bg-[#E5A93C] text-[#0C3B2E] rounded"
              >
                Apply for Admission
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
