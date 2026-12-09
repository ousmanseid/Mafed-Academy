'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Search,
  ChevronDown,
  Menu,
  X,
  Lock,
  ArrowRight,
  LogIn,
  LogOut,
} from 'lucide-react';
import { useAdmissionStatus } from '@/lib/admissions';
import { fetchAuthMe } from '@/lib/auth-me';
import { performServerLogoutAndCleanup } from '@/lib/logout-cleanup';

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
    href: '/#about',
  },
  {
    id: 'academics',
    labelEn: 'ACADEMICS',
    labelAm: 'አካዳሚክስ',
    href: '/#academics',
    dropdown: [
      {
        labelEn: 'National Curriculum (Grades 9–12)',
        labelAm: 'ብሔራዊ ስርአተ-ትምህርት (9–12ኛ ክፍል)',
        href: '/#academics',
      },
      {
        labelEn: 'Natural Science STEM Stream',
        labelAm: 'የተፈጥሮ ሳይንስ ዘርፍ',
        href: '/#academics',
      },
      {
        labelEn: 'Social Science Stream',
        labelAm: 'የማህበራዊ ሳይንስ ዘርፍ',
        href: '/#academics',
      },
    ],
  },
  {
    id: 'facilities',
    labelEn: 'FACILITIES',
    labelAm: 'ግብዓቶችና ክፍሎች',
    href: '/#facilities',
    dropdown: [
      {
        labelEn: 'Smart Classrooms',
        labelAm: 'ስማርት የመማሪያ ክፍሎች',
        href: '/#facilities',
      },
      {
        labelEn: 'Science Laboratories',
        labelAm: 'የሳይንስ ቤተ-ሙከራዎች',
        href: '/#facilities',
      },
      {
        labelEn: 'Modern Library',
        labelAm: 'ዘመናዊ ቤተ-መጽሐፍት',
        href: '/#facilities',
      },
      {
        labelEn: 'Safe Transport Fleet',
        labelAm: 'አስተማማኝ የተማሪዎች ትራንስፖርት',
        href: '/#facilities',
      },
    ],
  },
  {
    id: 'announcements',
    labelEn: 'ANNOUNCEMENTS',
    labelAm: 'ማስታወቂያዎች',
    href: '/#announcements',
    dropdown: [
      {
        labelEn: 'Official Notices & Bulletins',
        labelAm: 'ኦፊሴላዊ ማስታወቂያዎች',
        href: '/#announcements',
      },
      {
        labelEn: 'Admissions Announcements',
        labelAm: 'የምዝገባ ማስታወቂያዎች',
        href: '/#admissions-callout',
      },
      {
        labelEn: 'Academic Calendar & Terms',
        labelAm: 'የትምህርት ዘመን ካላንደር',
        href: '/#announcements',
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
    href: '/contact',
  },
];

const QUICK_SEARCH_DESTINATIONS = [
  { title: 'Online Admissions Application', subtitle: 'Grades 9–12 Student Registration', href: '/admissions/apply' },
  { title: 'Track Admission Status', subtitle: 'Check application review & ID status', href: '/admissions/status' },
  { title: 'Natural Science & Social Science', subtitle: 'Academic streams and curriculum overview', href: '/#academics' },
  { title: 'Campus Facilities & Labs', subtitle: 'Classrooms, labs, library & school transport', href: '/#facilities' },
  { title: 'Contact the School', subtitle: 'Campus location, contact desk & inquiry form', href: '/contact' },
  { title: 'Official Announcements', subtitle: 'Notices, vacancies, and academic updates', href: '/#announcements' },
  { title: 'Campus Photo Gallery', subtitle: 'Student life & academy highlights', href: '/gallery' },
  { title: 'Portal Login', subtitle: 'Sign in for staff, students & parents', href: '/login' },
  { title: 'Careers', subtitle: 'Open vacancies and application tracking', href: '/vacancies/track' },
];

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  currentLang = 'en',
  onLanguageChange,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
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
    fetchAuthMe()
      .then((res) => (res.ok ? res.data : null))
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
          } catch { }
        }
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignOut = async () => {
    await performServerLogoutAndCleanup();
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

  // Keep activeNavId in sync with route path or hash changes
  useEffect(() => {
    const handleLocationSync = () => {
      const path = window.location.pathname;
      const hash = window.location.hash.replace('#', '');
      if (path.startsWith('/contact')) {
        setActiveNavId('contact');
        return;
      }
      if (path.startsWith('/gallery')) {
        setActiveNavId('gallery');
        return;
      }
      if (!hash) {
        setActiveNavId('home');
      } else {
        const found = NAV_ITEMS.find(
          (item) => item.href === `#${hash}` || item.href === `/#${hash}`,
        );
        if (found) {
          setActiveNavId(found.id);
        }
      }
    };

    handleLocationSync();
    window.addEventListener('hashchange', handleLocationSync);
    return () => window.removeEventListener('hashchange', handleLocationSync);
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

  const filteredDestinations = QUICK_SEARCH_DESTINATIONS.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q)
    );
  });

  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 w-full bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90 font-sans shadow-[0_1px_0_rgba(11,24,67,0.06),0_8px_24px_-18px_rgba(11,24,67,0.35)]">
      {/* Brand accent line: navy to gold */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-gradient-to-r from-[#0B1843] via-[#B07D4F] to-[#DFB478]"
      />

      {/* MAIN NAVBAR */}
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-[72px] gap-4 xl:gap-6">
          {/* LEFT: Official School Crest & Wordmark */}
          <Link
            href="/"
            onClick={() => {
              setActiveNavId('home');
              updateIndicatorPosition('home');
              closeMobileMenu();
            }}
            className="flex items-center gap-2.5 sm:gap-3 shrink-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B07D4F]/60 rounded-lg"
            aria-label="MAFED Academy Home"
          >
            <div className="w-10 h-11 sm:w-11 sm:h-12 rounded-lg border border-[#D4DCF0] bg-white p-0.5 shadow-xs flex items-center justify-center shrink-0">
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
              <span className="text-[20px] sm:text-[22px] font-serif font-bold tracking-wider text-[#0B1843] leading-none">
                MAFED
              </span>
              <span className="text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-[0.3em] text-[#B07D4F] leading-tight mt-1">
                ACADEMY
              </span>
            </div>
          </Link>

          {/* CENTER: Desktop Navigation with Sliding Indicator */}
          <nav
            ref={navContainerRef}
            onMouseLeave={handleNavMouseLeave}
            className="hidden xl:flex items-center gap-x-6 2xl:gap-x-8 text-[12.5px] font-bold tracking-wider text-slate-700 uppercase whitespace-nowrap relative h-[72px]"
            aria-label="Main Navigation"
          >
            {/* Dynamic Sliding Gold Underline Indicator */}
            <span
              className="absolute bottom-4 h-[2.5px] bg-[#B07D4F] rounded-full transition-all duration-300 ease-out pointer-events-none"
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
                      aria-haspopup="true"
                      aria-expanded={isDropdownOpen}
                      onClick={() => {
                        setActiveNavId(item.id);
                        updateIndicatorPosition(item.id);
                        setActiveDropdown(isDropdownOpen ? null : item.id);
                      }}
                      className={`flex items-center gap-1 py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:text-[#0B1843] ${isHighlighted ? 'text-[#0B1843]' : 'text-slate-600 hover:text-[#0B1843]'
                        }`}
                    >
                      <span>{label}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${isDropdownOpen
                          ? 'rotate-180 text-[#B07D4F]'
                          : 'text-slate-400 group-hover:text-[#0B1843]'
                          }`}
                      />
                    </button>

                    {/* Dropdown Menu */}
                    {isDropdownOpen && (
                      <div className="absolute top-full -mt-2 -left-3 w-64 bg-white rounded-xl shadow-xl border border-[#D4DCF0] border-t-2 border-t-[#B07D4F] py-2 px-1.5 z-50 normal-case tracking-normal animate-in fade-in slide-in-from-top-1 duration-150">
                        {item.dropdown.map((sub, sIdx) => {
                          const subLabel = currentLang === 'am' ? sub.labelAm : sub.labelEn;
                          return (
                            <Link
                              key={sIdx}
                              href={sub.href}
                              onClick={() => {
                                setActiveNavId(item.id);
                                setActiveDropdown(null);
                              }}
                              className="block px-3 py-2 text-[13px] font-semibold text-slate-700 hover:text-[#0B1843] hover:bg-[#F2F4FA] rounded-lg transition-colors"
                            >
                              {subLabel}
                            </Link>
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
                      className={`py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${isHighlighted ? 'text-[#0B1843]' : 'text-slate-600 hover:text-[#0B1843]'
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
                      className={`py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${isHighlighted ? 'text-[#0B1843]' : 'text-slate-600 hover:text-[#0B1843]'
                        }`}
                    >
                      {label}
                    </a>
                  )}
                </div>
              );
            })}
          </nav>

          {/* RIGHT: Search, Login / Profile, Admissions CTA, Menu Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="p-2 rounded-full text-slate-600 hover:text-[#0B1843] hover:bg-[#F2F4FA] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B07D4F]/60 cursor-pointer"
              aria-label="Search"
              aria-expanded={searchOpen}
            >
              <Search className="w-[18px] h-[18px] stroke-[2.2]" />
            </button>

            {authUser ? (
              <div className="relative hidden sm:block">
                <button
                  type="button"
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  aria-haspopup="true"
                  aria-expanded={profileDropdownOpen}
                  className="flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border border-[#D4DCF0] bg-white hover:bg-[#F2F4FA] text-[#0B1843] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B07D4F]/60"
                >
                  <div className="w-7 h-7 rounded-full bg-[#0B1843] text-[#DFB478] font-bold text-[11px] flex items-center justify-center">
                    {authUser.avatarInitials}
                  </div>
                  <span className="text-xs font-bold max-w-[110px] truncate">{authUser.name}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#B07D4F]" />
                </button>

                {profileDropdownOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-100 p-2 z-50 normal-case">
                    <div className="p-2 border-b border-slate-100">
                      <p className="font-bold text-xs text-slate-900 truncate">{authUser.name}</p>
                      <p className="text-[10px] text-slate-500 font-medium">{authUser.roleTitle}</p>
                    </div>
                    <div className="py-1">
                      <Link
                        href={authUser.dashboardUrl}
                        onClick={() => setProfileDropdownOpen(false)}
                        className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-[#F2F4FA] hover:text-[#0B1843] rounded-lg transition-colors"
                      >
                        <span>Workspace Dashboard</span>
                        <ArrowRight className="w-3 h-3 text-[#B07D4F]" />
                      </Link>
                      <Link
                        href={`${authUser.dashboardUrl}/profile`}
                        onClick={() => setProfileDropdownOpen(false)}
                        className="block px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-[#F2F4FA] hover:text-[#0B1843] rounded-lg transition-colors"
                      >
                        My Profile
                      </Link>
                    </div>
                    <div className="pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="ui-cta w-full flex items-center gap-2 text-left px-3 py-2 text-xs font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 hover:shadow-sm rounded-lg cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="ui-bold-stable" data-label="Log Out">Log Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/login"
                className="ui-cta hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#0B1843]/15 bg-white text-[#0B1843] text-xs font-bold tracking-wide hover:border-[#0B1843] hover:bg-[#0B1843] hover:text-white hover:shadow-[0_6px_18px_-8px_rgba(11,24,67,0.6)] active:bg-[#07102E]"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="ui-bold-stable" data-label="Login">Login</span>
              </Link>
            )}

            {/* Dynamic Admission CTA */}
            {isAdmissionOpen ? (
              <Link
                href="/admissions/apply"
                className="ui-cta hidden md:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#DFB478] hover:bg-[#caa065] active:bg-[#B07D4F] text-[#0B1843] text-xs font-bold uppercase tracking-wider shadow-xs hover:shadow-[0_6px_18px_-6px_rgba(223,180,120,0.8)]"
              >
                <span>Apply Now</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <span className="hidden xl:inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#DFB478]/60 bg-[#FBF7F1] text-[#8A5F38] text-[11px] font-semibold uppercase tracking-wider select-none">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>Admissions Closed</span>
              </span>
            )}

            {/* Menu Toggle (below xl) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="xl:hidden p-2 rounded-lg text-[#0B1843] hover:bg-[#F2F4FA] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B07D4F]/60 cursor-pointer"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* SEARCH DROPDOWN DRAWER */}
      {searchOpen && (
        <div className="border-t border-[#D4DCF0] bg-[#FAF9F6] py-4 px-4 sm:px-6 lg:px-8 animate-in fade-in duration-150">
          <div className="max-w-3xl mx-auto space-y-3">
            <div className="flex items-center gap-3 bg-white px-4 py-2.5 rounded-lg border border-[#D4DCF0] shadow-xs">
              <Search className="w-4 h-4 text-[#0B1843] shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search admissions, academic streams, facilities, gallery, or contact..."
                className="w-full bg-transparent border-none text-xs sm:text-sm focus:ring-0 focus:outline-none text-slate-800 placeholder:text-slate-400"
                autoFocus
              />
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSearchQuery('');
                }}
                className="text-slate-500 hover:text-[#0B1843] text-xs font-semibold px-2.5 py-1 rounded hover:bg-[#F2F4FA] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredDestinations.slice(0, 6).map((dest) => (
                <Link
                  key={dest.href}
                  href={dest.href}
                  onClick={() => {
                    setSearchOpen(false);
                    setSearchQuery('');
                  }}
                  className="flex items-center justify-between px-3.5 py-2.5 bg-white rounded-lg border border-slate-200 hover:border-[#0B1843] hover:bg-[#F2F4FA] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B1843] truncate">{dest.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">{dest.subtitle}</p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#B07D4F] shrink-0 ml-2" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* RESPONSIVE MENU DRAWER (mobile + tablet + small laptop) */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-slate-200 bg-white shadow-xl max-h-[calc(100vh-4rem)] overflow-y-auto">
          <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8 pt-4 pb-6 space-y-5">
            <nav
              className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1 font-semibold text-sm text-slate-800"
              aria-label="Mobile Navigation"
            >
              {NAV_ITEMS.map((item) => {
                const label = currentLang === 'am' ? item.labelAm : item.labelEn;
                const isSelected = activeNavId === item.id;
                return (
                  <div key={item.id} className="border-b border-slate-100 py-2">
                    {item.href.startsWith('/') ? (
                      <Link
                        href={item.href}
                        onClick={() => {
                          setActiveNavId(item.id);
                          closeMobileMenu();
                        }}
                        className={`flex items-center gap-2 py-1.5 tracking-wide transition-colors ${isSelected ? 'text-[#0B1843] font-bold' : 'hover:text-[#0B1843]'
                          }`}
                      >
                        {isSelected && (
                          <span aria-hidden="true" className="w-1 h-4 rounded-full bg-[#B07D4F]" />
                        )}
                        {label}
                      </Link>
                    ) : (
                      <a
                        href={item.href}
                        onClick={() => {
                          setActiveNavId(item.id);
                          closeMobileMenu();
                        }}
                        className={`flex items-center gap-2 py-1.5 tracking-wide uppercase transition-colors ${isSelected ? 'text-[#0B1843] font-bold' : 'hover:text-[#0B1843]'
                          }`}
                      >
                        {isSelected && (
                          <span aria-hidden="true" className="w-1 h-4 rounded-full bg-[#B07D4F]" />
                        )}
                        {label}
                      </a>
                    )}

                    {/* Mobile Sub-Links */}
                    {item.dropdown && (
                      <div className="pl-3 pt-1 space-y-1">
                        {item.dropdown.map((sub, sIdx) => {
                          const subLabel = currentLang === 'am' ? sub.labelAm : sub.labelEn;
                          return (
                            <Link
                              key={sIdx}
                              href={sub.href}
                              onClick={closeMobileMenu}
                              className="block py-1 text-xs font-medium text-slate-500 hover:text-[#0B1843]"
                            >
                              {subLabel}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="border-b border-slate-100 py-2">
                <Link
                  href="/vacancies/track"
                  onClick={closeMobileMenu}
                  className="block py-1.5 tracking-wide uppercase hover:text-[#0B1843]"
                >
                  Careers
                </Link>
              </div>
            </nav>

            {/* Mobile Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              {authUser ? (
                <>
                  <Link
                    href={authUser.dashboardUrl}
                    onClick={closeMobileMenu}
                    className="flex-1 text-center py-2.5 text-xs font-bold uppercase tracking-wider bg-[#0B1843] hover:bg-[#162A63] text-white rounded-full block truncate px-4"
                  >
                    Go to Dashboard ({authUser.name})
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="ui-cta flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 active:bg-red-100 rounded-full border border-red-200 hover:border-red-300"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Log Out</span>
                  </button>
                </>
              ) : (
                <Link
                  href="/login"
                  onClick={closeMobileMenu}
                  className="ui-cta flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-wider bg-[#0B1843] hover:bg-[#162A63] active:bg-[#07102E] text-white rounded-full shadow-sm hover:shadow-md"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#DFB478]" aria-hidden="true" />
                  Login
                </Link>
              )}
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  onClick={closeMobileMenu}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold uppercase tracking-wider bg-[#DFB478] hover:bg-[#caa065] text-[#0B1843] rounded-full"
                >
                  Apply for Admission
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <span className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold uppercase tracking-wider border border-[#DFB478]/60 bg-[#FBF7F1] text-[#8A5F38] rounded-full select-none">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  Admissions Closed
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
