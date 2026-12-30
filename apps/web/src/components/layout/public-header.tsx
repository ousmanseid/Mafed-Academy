'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from '@/components/ui/link';
import Image from 'next/image';
import {
  Mail,
  MapPin,
  Phone,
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
import { fetchAuthMe, mayBeSignedIn } from '@/lib/auth-me';
import { performServerLogoutAndCleanup } from '@/lib/logout-cleanup';
import { SCHOOL_EMAIL, SCHOOL_PHONE, SCHOOL_PHONE_TEL } from '@/lib/school-contact';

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

const CONTACT_LOCATION = 'Addis Ababa, Bole Bulbula';
const CONTACT_EMAIL = SCHOOL_EMAIL;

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
    href: '/news',
    dropdown: [
      {
        labelEn: 'All News & Announcements',
        labelAm: 'ኦፊሴላዊ ማስታወቂያዎች',
        href: '/news',
      },
      {
        labelEn: 'Admissions Announcements',
        labelAm: 'የምዝገባ ማስታወቂያዎች',
        href: '/#admissions-callout',
      },
      {
        labelEn: 'Academic Calendar & Terms',
        labelAm: 'የትምህርት ዘመን ካላንደር',
        href: '/news?category=Academic',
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
  { title: 'Campus & Contact Desk', subtitle: 'Campus location, contact desk & inquiry form', href: '/contact' },
  { title: 'News & Events', subtitle: 'School news, notices, events and academic updates', href: '/news' },
  { title: 'Career', subtitle: 'Recruitment application tracking', href: '/vacancies/track' },
  { title: 'Campus Photo Gallery', subtitle: 'Student life & academy highlights', href: '/gallery' },
  { title: 'SMIS Workspace Login', subtitle: 'Portal sign in for staff, students & parents', href: '/login' },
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

    if (!mayBeSignedIn()) return;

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
                roles: Array.isArray(data.user.roles) ? data.user.roles : [data.user.actorCode],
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
      if (path.startsWith('/news')) {
        setActiveNavId('announcements');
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

  return (
    <header className="sticky top-0 z-50 w-full bg-white font-sans shadow-xs">
      {/* 1. TOP UTILITY STRIP (Crest Navy #07102E with Crimson Accent Line) */}
      <div className="bg-[#07102E] text-white text-xs py-2 px-4 sm:px-6 lg:px-10 border-b-2 border-[#540518] hidden md:block">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-6">
          {/* Contact Details Left: Location | Phone | Email */}
          <div className="flex items-center gap-4 xl:gap-5 text-[12px] font-medium tracking-wide text-white/85 whitespace-nowrap min-w-0">
            <span className="hidden xl:flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#DFB478] stroke-[2] shrink-0" aria-hidden="true" />
              <span>{CONTACT_LOCATION}</span>
            </span>
            <span className="hidden xl:block h-3.5 w-px bg-white/20" aria-hidden="true" />
            <a
              href={SCHOOL_PHONE_TEL}
              className="flex items-center gap-1.5 hover:text-[#DFB478] transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-[#DFB478] stroke-[2] shrink-0" aria-hidden="true" />
              <span>{SCHOOL_PHONE}</span>
            </a>
            <span className="h-3.5 w-px bg-white/20" aria-hidden="true" />
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="flex items-center gap-1.5 hover:text-[#DFB478] transition-colors"
              aria-label={`Email ${CONTACT_EMAIL}`}
              title={CONTACT_EMAIL}
            >
              <Mail className="w-3.5 h-3.5 text-[#DFB478] stroke-[2] shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">{CONTACT_EMAIL}</span>
            </a>
          </div>

          {/* Utility Links Right: News & Events | Career | Login | ADMISSIONS OPEN */}
          <div className="flex items-center space-x-4 lg:space-x-5 text-[12px] font-medium whitespace-nowrap">
            <Link
              href="/news"
              className="py-1 text-white/90 hover:text-[#DFB478] transition-colors"
            >
              News &amp; Events
            </Link>
            <span className="text-white/30 select-none" aria-hidden="true">|</span>
            <Link
              href="/vacancies/track"
              className="py-1 text-white/90 hover:text-[#DFB478] transition-colors"
            >
              Career
            </Link>
            <span className="text-white/30 select-none" aria-hidden="true">|</span>
            {authUser ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer focus:outline-none border border-white/20"
                >
                  <div className="w-5 h-5 rounded-full bg-[#DFB478] text-[#0B1843] font-bold text-[10px] flex items-center justify-center">
                    {authUser.avatarInitials}
                  </div>
                  <span className="text-[11px] font-bold max-w-[120px] truncate">{authUser.name}</span>
                  <ChevronDown className="w-3 h-3 text-[#DFB478]" />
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
                        className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-[#F2F4FA] hover:text-[#0B1843] rounded-lg transition-colors"
                      >
                        <span>Workspace Dashboard</span>
                        <ArrowRight className="w-3 h-3 text-[#540518]" />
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
                className="ui-cta inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border border-[#DFB478]/60 bg-white/5 text-white font-semibold shadow-none hover:bg-[#DFB478] hover:border-[#DFB478] hover:text-[#0B1843] hover:shadow-[0_6px_18px_-6px_rgba(223,180,120,0.8)] active:bg-[#caa065] active:shadow-[0_2px_6px_-3px_rgba(223,180,120,0.8)]"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="ui-bold-stable" data-label="Login">Login</span>
              </Link>
            )}

            {/* Dynamic Admission CTA Button */}
            <div className="ml-2">
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center bg-[#DFB478] hover:bg-[#caa065] text-[#0B1843] font-bold text-[11px] uppercase tracking-wider px-3.5 py-1.5 rounded-sm shadow-xs transition-colors"
                >
                  <span>ADMISSIONS OPEN</span>
                </Link>
              ) : (
                <div className="inline-flex items-center bg-white/10 text-[#DFB478] border border-[#DFB478]/40 font-semibold text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-sm select-none">
                  <Lock className="w-3 h-3 text-[#DFB478] mr-1" />
                  <span>ADMISSIONS CLOSED</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN NAVBAR - Pure White */}
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 border-b border-slate-100">
        <div className="flex items-center justify-between h-[72px] sm:h-[84px] gap-2 sm:gap-6">
          {/* FAR LEFT: Official School Crest & Wordmark */}
          <Link
            href="/"
            onClick={() => {
              setActiveNavId('home');
              updateIndicatorPosition('home');
            }}
            className="flex items-center gap-2 sm:gap-3.5 xl:shrink-0 min-w-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DFB478]/70 focus-visible:ring-offset-2"
            aria-label="MAFED Academy Home"
          >
            {/* Official crest (336x414): height fixed, width follows its aspect ratio */}
            <Image
              src="/images/mafed-crest.png"
              alt="MAFED Academy Crest"
              width={48}
              height={59}
              className="h-12 sm:h-[58px] w-auto shrink-0 object-contain"
              priority
            />
            <span className="font-serif font-bold uppercase leading-none whitespace-nowrap tracking-[0.02em] min-[360px]:tracking-[0.06em] text-[16px] min-[360px]:text-[18px] sm:text-[21px] xl:text-[23px]">
              <span className="text-[#0B1843]">Mafed</span>{' '}
              <span className="text-[#540518]">Academy</span>
            </span>
          </Link>

          {/* RIGHT: Navigation Links with Dynamic Sliding Indicator + Search */}
          <div className="hidden xl:flex items-center h-full">
            <nav
              ref={navContainerRef}
              onMouseLeave={handleNavMouseLeave}
              className="flex items-center gap-x-7 2xl:gap-x-9 text-[12.5px] font-bold tracking-[0.08em] text-slate-700 uppercase whitespace-nowrap relative h-full"
              aria-label="Main Navigation"
            >
              {/* Dynamic Sliding Crimson-Navy Underline Indicator */}
              <span
                className="absolute bottom-6 h-[2.5px] bg-[#540518] rounded-full transition-all duration-300 ease-out pointer-events-none"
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
                        className={`flex items-center gap-1 py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer focus:outline-none ${isHighlighted ? 'text-[#0B1843]' : 'text-slate-700 hover:text-[#0B1843]'
                          }`}
                      >
                        <span>{label}</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${isDropdownOpen
                            ? 'rotate-180 text-[#0B1843]'
                            : 'text-slate-500 group-hover:text-[#0B1843]'
                            }`}
                        />
                      </button>

                      {/* Dropdown Menu */}
                      {isDropdownOpen && (
                        <div className="absolute top-full -mt-4 -left-3 w-64 bg-white rounded-lg shadow-xl border border-[#D4DCF0] py-2 px-1.5 z-50 normal-case animate-in fade-in slide-in-from-top-1 duration-150">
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
                                className="block px-3 py-2 text-xs font-semibold text-slate-700 hover:text-[#0B1843] hover:bg-[#F2F4FA] rounded transition-colors"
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
                        className={`py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${isHighlighted ? 'text-[#0B1843]' : 'text-slate-700 hover:text-[#0B1843]'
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
                        className={`py-2 font-bold tracking-wider transition-colors duration-200 cursor-pointer ${isHighlighted ? 'text-[#0B1843]' : 'text-slate-700 hover:text-[#0B1843]'
                          }`}
                      >
                        {label}
                      </a>
                    )}
                  </div>
                );
              })}
            </nav>

            {/* Search Icon on the Far Right, set apart by a hairline divider */}
            <span className="ml-7 2xl:ml-9 mr-4 h-6 w-px bg-slate-200" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="p-2 -mr-2 rounded-full text-slate-600 hover:text-[#0B1843] hover:bg-[#F2F4FA] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#DFB478]/70 cursor-pointer"
              aria-label="Search"
              aria-expanded={searchOpen}
            >
              <Search className="w-4 h-4 stroke-[2.2]" />
            </button>
          </div>

          {/* Mobile Right Controls: Search & Hamburger Menu */}
          <div className="flex xl:hidden items-center gap-0.5 sm:gap-1 shrink-0 -mr-2">
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:text-[#0B1843] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1843]"
              aria-label="Search"
              aria-expanded={searchOpen}
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 hover:text-[#0B1843] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1843]"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* 3. SEARCH DROPDOWN DRAWER */}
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
                className="w-full bg-transparent border-none text-xs sm:text-sm focus:ring-0 focus:outline-none text-slate-800 placeholder:text-slate-500"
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
                  <ArrowRight className="w-3.5 h-3.5 text-[#540518] shrink-0 ml-2" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. RESPONSIVE MOBILE MENU DRAWER */}
      {mobileMenuOpen && (
        <div className="xl:hidden border-t border-slate-200 bg-white px-5 sm:px-6 lg:px-10 pt-4 pb-6 space-y-4 shadow-xl max-h-[calc(100dvh-4.5rem)] sm:max-h-[calc(100dvh-5.25rem)] md:max-h-[calc(100dvh-8.5rem)] overflow-y-auto overscroll-contain">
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
                      className={`block py-2.5 transition-colors ${isSelected ? 'text-[#0B1843] font-bold' : 'hover:text-[#0B1843]'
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
                      className={`block py-2.5 transition-colors uppercase ${isSelected ? 'text-[#0B1843] font-bold' : 'hover:text-[#0B1843]'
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
                          <Link
                            key={sIdx}
                            href={sub.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className="block py-1 text-xs text-slate-500 hover:text-[#0B1843]"
                          >
                            • {subLabel}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Secondary Links (top-bar items) */}
          <div className="flex items-center gap-3 text-sm font-semibold text-slate-800">
            <Link
              href="/news"
              onClick={() => setMobileMenuOpen(false)}
              className="flex-1 text-center py-2 rounded border border-slate-200 hover:border-[#0B1843] hover:text-[#0B1843] transition-colors"
            >
              News &amp; Events
            </Link>
            <Link
              href="/vacancies/track"
              onClick={() => setMobileMenuOpen(false)}
              className="flex-1 text-center py-2 rounded border border-slate-200 hover:border-[#0B1843] hover:text-[#0B1843] transition-colors"
            >
              Career
            </Link>
          </div>

          {/* Contact Details */}
          <div className="rounded-lg bg-[#F7F8FC] border border-slate-100 px-4 py-3 space-y-2.5 text-[13px] font-medium text-slate-600">
            <div className="flex items-center gap-2.5">
              <MapPin className="w-4 h-4 text-[#540518] shrink-0" aria-hidden="true" />
              <span>{CONTACT_LOCATION}</span>
            </div>
            <a
              href={SCHOOL_PHONE_TEL}
              className="flex items-center gap-2.5 hover:text-[#0B1843] transition-colors"
            >
              <Phone className="w-4 h-4 text-[#540518] shrink-0" aria-hidden="true" />
              <span>{SCHOOL_PHONE}</span>
            </a>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="flex items-center gap-2.5 hover:text-[#0B1843] transition-colors break-all"
            >
              <Mail className="w-4 h-4 text-[#540518] shrink-0" aria-hidden="true" />
              <span>{CONTACT_EMAIL}</span>
            </a>
          </div>

          {/* Quick Mobile Action Links */}
          <div className="pt-2 border-t border-slate-100 flex flex-col space-y-2">
            {authUser ? (
              <div className="space-y-2">
                <Link
                  href={authUser.dashboardUrl}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 text-xs font-bold uppercase tracking-wider bg-[#0B1843] text-white rounded block"
                >
                  Go to Dashboard ({authUser.name})
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="ui-cta w-full flex items-center justify-center gap-2 py-2 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 active:bg-red-100 rounded border border-red-200 hover:border-red-300"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Log Out</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="ui-cta w-full flex items-center justify-center gap-2 py-2.5 text-xs font-bold uppercase tracking-wider bg-[#0B1843] hover:bg-[#162A63] active:bg-[#07102E] text-white rounded shadow-sm hover:shadow-md"
              >
                <LogIn className="w-3.5 h-3.5 text-[#DFB478]" aria-hidden="true" />
                Portal Login
              </Link>
            )}
            {isAdmissionOpen && (
              <Link
                href="/admissions/apply"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-2.5 text-xs font-bold uppercase tracking-wider bg-[#DFB478] text-[#0B1843] rounded"
              >
                Apply for Admission
              </Link>
            )}
            {!isAdmissionOpen && (
              <div className="w-full flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold uppercase tracking-wider border border-[#DFB478]/60 bg-[#FBF7F1] text-[#8A5F38] rounded select-none">
                <Lock className="w-3 h-3" aria-hidden="true" />
                Admissions Closed
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
