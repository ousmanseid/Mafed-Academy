'use client';

import React, { useState } from 'react';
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
  Sparkles,
} from 'lucide-react';
import { Button } from '../ui/button';
import { useAdmissionStatus } from '@/lib/admissions';

export interface PublicHeaderProps {
  currentLang?: 'en' | 'am';
  onLanguageChange?: (lang: 'en' | 'am') => void;
}

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  currentLang = 'en',
  onLanguageChange,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [academicsOpen, setAcademicsOpen] = useState(false);
  const [facilitiesOpen, setFacilitiesOpen] = useState(false);
  const [announcementsOpen, setAnnouncementsOpen] = useState(false);

  const { isOpen: isAdmissionOpen } = useAdmissionStatus();

  return (
    <header className="sticky top-0 z-50 w-full bg-white font-sans shadow-sm">
      {/* 1. TOP UTILITY STRIP (Exact Stitch: #0C3B2E) */}
      <div className="bg-[#0C3B2E] text-white text-xs py-2 px-4 sm:px-6 lg:px-8 border-b border-white/10 hidden md:block">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Contact Details Left: Phone, Email, Location */}
          <div className="flex items-center space-x-5 text-emerald-100 text-[11px] font-medium tracking-wide">
            <a
              href="tel:+251912344908"
              className="flex items-center gap-1.5 hover:text-[#D99B26] transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>+251 912 344 908</span>
            </a>
            <span className="text-emerald-700/60">|</span>
            <a
              href="mailto:info@mafedschool.edu.et"
              className="flex items-center gap-1.5 hover:text-[#D99B26] transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>info@mafedschool.edu.et</span>
            </a>
            <span className="text-emerald-700/60">|</span>
            <div className="flex items-center gap-1.5 text-emerald-200">
              <MapPin className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>Bole Sub-City, Addis Ababa, Ethiopia</span>
            </div>
          </div>

          {/* Utility Links Right: Career | Alumni | News & Events | Login | ADMISSIONS OPEN */}
          <div className="flex items-center space-x-4 text-[11px] font-medium">
            <a href="#about" className="text-emerald-200 hover:text-[#D99B26] transition-colors">
              Career
            </a>
            <span className="text-emerald-700/60">|</span>
            <Link href="/alumni" className="text-emerald-200 hover:text-[#D99B26] transition-colors">
              Alumni
            </Link>
            <span className="text-emerald-700/60">|</span>
            <a href="#announcements" className="text-emerald-200 hover:text-[#D99B26] transition-colors">
              News &amp; Events
            </a>
            <span className="text-emerald-700/60">|</span>
            <Link
              href="/login"
              className="text-white hover:text-[#D99B26] font-semibold transition-colors"
            >
              Login
            </Link>

            {/* Dynamic Admission CTA Button */}
            <div className="ml-1">
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center bg-[#D99B26] hover:bg-[#c6891e] text-[#0C3B2E] font-extrabold text-[10.5px] uppercase tracking-wider px-3 py-1 rounded shadow-sm transition-colors"
                >
                  <span>ADMISSIONS OPEN</span>
                </Link>
              ) : (
                <div className="inline-flex items-center bg-white/10 text-amber-200 border border-amber-300/30 font-semibold text-[10.5px] uppercase tracking-wider px-2.5 py-0.5 rounded cursor-default select-none">
                  <span>ADMISSIONS CLOSED</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN NAVBAR - Strictly ONE horizontal row on desktop, never wraps */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[76px] gap-4 flex-nowrap">
          {/* Brand Logo (Exact Crest Emblem + MAFED ACADEMY + Subtitle) */}
          <Link href="/" className="flex items-center gap-3 shrink-0 group">
            <div className="w-11 h-12 relative flex items-center justify-center shrink-0">
              <Image
                src="/images/mafed-crest.png"
                alt="MAFED Academy Crest"
                width={44}
                height={48}
                className="object-contain group-hover:scale-105 transition-transform"
                priority
              />
            </div>
            <div className="flex flex-col">
              <span className="text-2xl font-serif font-black tracking-wider text-[#0C3B2E] leading-none">
                MAFED
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.26em] text-slate-800 leading-tight mt-0.5">
                A C A D E M Y
              </span>
              <span className="text-[8px] font-semibold uppercase tracking-[0.16em] text-slate-400 leading-none mt-0.5">
                ADDIS ABABA • EXCELLENCE &amp; ETHICS
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links - Single Row Matching Stitch Reference */}
          <nav className="hidden lg:flex items-center space-x-6 xl:space-x-7 text-[12.5px] font-bold tracking-wider text-slate-700 uppercase whitespace-nowrap">
            {/* HOME with active emerald underline indicator */}
            <Link
              href="/"
              className="text-[#0C3B2E] border-b-2 border-[#0C3B2E] pb-1 transition-colors"
            >
              HOME
            </Link>

            <a
              href="#about"
              className="hover:text-[#0C3B2E] pb-1 transition-colors"
            >
              ABOUT US
            </a>

            {/* ACADEMICS dropdown */}
            <div
              className="relative py-2"
              onMouseEnter={() => setAcademicsOpen(true)}
              onMouseLeave={() => setAcademicsOpen(false)}
            >
              <button
                type="button"
                className="flex items-center gap-1 hover:text-[#0C3B2E] transition-colors uppercase font-bold"
              >
                <span>ACADEMICS</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
              {academicsOpen && (
                <div className="absolute top-full left-0 w-60 bg-white rounded-lg shadow-xl border border-slate-100 py-2 z-50 normal-case">
                  <a
                    href="#academics"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    National Curriculum (Grades 9–12)
                  </a>
                  <a
                    href="#academics"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Natural Science STEM Stream
                  </a>
                  <a
                    href="#academics"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Social Science Stream
                  </a>
                </div>
              )}
            </div>

            {/* FACILITIES dropdown */}
            <div
              className="relative py-2"
              onMouseEnter={() => setFacilitiesOpen(true)}
              onMouseLeave={() => setFacilitiesOpen(false)}
            >
              <button
                type="button"
                className="flex items-center gap-1 hover:text-[#0C3B2E] transition-colors uppercase font-bold"
              >
                <span>FACILITIES</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
              {facilitiesOpen && (
                <div className="absolute top-full left-0 w-56 bg-white rounded-lg shadow-xl border border-slate-100 py-2 z-50 normal-case">
                  <a
                    href="#facilities"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Smart Classrooms
                  </a>
                  <a
                    href="#facilities"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Science Laboratories
                  </a>
                  <a
                    href="#facilities"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Modern Library
                  </a>
                  <a
                    href="#facilities"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Safe Transport Fleet
                  </a>
                </div>
              )}
            </div>

            {/* ANNOUNCEMENTS dropdown */}
            <div
              className="relative py-2"
              onMouseEnter={() => setAnnouncementsOpen(true)}
              onMouseLeave={() => setAnnouncementsOpen(false)}
            >
              <button
                type="button"
                className="flex items-center gap-1 hover:text-[#0C3B2E] transition-colors uppercase font-bold"
              >
                <span>ANNOUNCEMENTS</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
              {announcementsOpen && (
                <div className="absolute top-full left-0 w-60 bg-white rounded-lg shadow-xl border border-slate-100 py-2 z-50 normal-case">
                  <a
                    href="#announcements"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Official Notices &amp; Bulletins
                  </a>
                  <a
                    href="#admissions-callout"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Admissions Announcements
                  </a>
                  <a
                    href="#announcements"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Academic Calendar &amp; Terms
                  </a>
                </div>
              )}
            </div>

            <a
              href="#gallery"
              className="hover:text-[#0C3B2E] pb-1 transition-colors"
            >
              GALLERY
            </a>

            <a
              href="#contact"
              className="hover:text-[#0C3B2E] pb-1 transition-colors"
            >
              CONTACT
            </a>

            {/* Search Icon on the right */}
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="text-slate-600 hover:text-[#0C3B2E] p-1 transition-colors"
              aria-label="Search"
            >
              <Search className="w-4 h-4" />
            </button>
          </nav>

          {/* Mobile Right Controls: Only ONE Login Button & Hamburger */}
          <div className="flex lg:hidden items-center space-x-2 shrink-0">
            <Link href="/login">
              <Button
                variant="primary"
                size="sm"
                className="text-xs px-3 py-1.5 font-bold uppercase bg-[#0C3B2E] text-white"
              >
                Login
              </Button>
            </Link>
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

      {/* Search Input Bar Dropdown */}
      {searchOpen && (
        <div className="border-t border-slate-100 bg-slate-50 py-3 px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search programs, admissions, faculty, or announcements..."
              className="w-full bg-transparent border-none text-xs focus:ring-0 focus:outline-none text-slate-800"
              autoFocus
            />
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="text-slate-400 hover:text-slate-600 text-xs px-2 py-1"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* 3. MOBILE MENU (Clean Slide-Down Panel) */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-5 pt-4 pb-6 space-y-4 shadow-xl">
          <nav className="flex flex-col space-y-3 font-semibold text-sm text-slate-800">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="text-[#0C3B2E] font-bold py-1 border-b border-slate-100"
            >
              HOME
            </Link>
            <a
              href="#about"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E] py-1 border-b border-slate-100 uppercase"
            >
              ABOUT US
            </a>
            <a
              href="#academics"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E] py-1 border-b border-slate-100 uppercase"
            >
              ACADEMICS
            </a>
            <a
              href="#facilities"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E] py-1 border-b border-slate-100 uppercase"
            >
              FACILITIES
            </a>
            <a
              href="#announcements"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E] py-1 border-b border-slate-100 uppercase"
            >
              ANNOUNCEMENTS
            </a>
            <a
              href="#gallery"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E] py-1 border-b border-slate-100 uppercase"
            >
              GALLERY
            </a>
            <Link
              href="/alumni"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E] py-1 border-b border-slate-100 uppercase"
            >
              ALUMNI
            </Link>
            <a
              href="#contact"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E] py-1 border-b border-slate-100 uppercase"
            >
              CONTACT
            </a>
          </nav>

          <div className="pt-3 border-t border-slate-100 flex flex-col space-y-2.5">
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
              <Button variant="primary" className="w-full text-xs font-bold uppercase tracking-wider py-2.5 bg-[#0C3B2E]">
                Login to Portal
              </Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
