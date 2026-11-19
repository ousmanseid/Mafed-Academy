'use client';

import React, { useState } from 'react';
import Link from 'next/link';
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
  Sparkles,
} from 'lucide-react';
import { Button } from '../ui/button';
import { useAdmissionStatus } from '@/lib/admissions';

export const PublicHeader: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [academicsOpen, setAcademicsOpen] = useState(false);
  const [admissionsOpen, setAdmissionsOpen] = useState(false);
  const [facilitiesOpen, setFacilitiesOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const { isOpen: isAdmissionOpen, isLoading: isAdmissionLoading } = useAdmissionStatus();

  return (
    <header className="sticky top-0 z-50 w-full bg-white shadow-sm font-sans transition-all">
      {/* 1. TOP UTILITY BAR (Clean, Professional, Elevated) */}
      <div className="bg-[#061D16] text-white text-xs py-2 px-4 sm:px-6 lg:px-8 border-b border-white/10 hidden md:block">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Contact Details Left */}
          <div className="flex items-center space-x-5 text-slate-200 text-[11px] font-medium tracking-wide">
            <a
              href="tel:+251911658920"
              className="flex items-center gap-1.5 hover:text-[#D99B26] transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>+251 91 165 8920</span>
            </a>
            <span className="text-white/20">|</span>
            <a
              href="mailto:info@mafedschool.com"
              className="flex items-center gap-1.5 hover:text-[#D99B26] transition-colors"
            >
              <Mail className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>info@mafedschool.com</span>
            </a>
            <span className="text-white/20">|</span>
            <div className="flex items-center gap-1.5 text-slate-300">
              <MapPin className="w-3.5 h-3.5 text-[#D99B26]" />
              <span>Gerji Mebrathail, Addis Ababa</span>
            </div>
          </div>

          {/* Quick Utility Links Right */}
          <div className="flex items-center space-x-4 text-[11px] font-medium">
            <a href="#about" className="text-slate-300 hover:text-[#D99B26] transition-colors">
              Alumni
            </a>
            <span className="text-white/20">|</span>
            <a href="#announcements" className="text-slate-300 hover:text-[#D99B26] transition-colors">
              News &amp; Media
            </a>
            <span className="text-white/20">|</span>
            {/* SINGLE EXCLUSIVE LOGIN LINK */}
            <Link
              href="/login"
              className="text-slate-200 hover:text-[#D99B26] font-semibold transition-colors flex items-center gap-1"
            >
              <span>Login</span>
            </Link>

            {/* ADMISSION STATUS ACTION / BADGE (Replaces "Get In Touch") */}
            <div className="ml-2">
              {isAdmissionOpen ? (
                <Link
                  href="/admissions/apply"
                  className="inline-flex items-center gap-1.5 bg-[#D99B26] hover:bg-[#c6891e] text-[#0C3B2E] font-bold text-[11px] uppercase tracking-wider px-3.5 py-1 rounded transition-colors shadow-sm"
                >
                  <Sparkles className="w-3 h-3 text-[#0C3B2E]" />
                  <span>Apply Now</span>
                </Link>
              ) : (
                <div className="inline-flex items-center gap-1.5 bg-white/10 text-amber-200/90 border border-amber-300/30 text-[11px] font-medium px-3 py-0.5 rounded cursor-default select-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  <span>Admissions Currently Closed</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN NAVBAR */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Brand Logo (Exact Stitch Monogram & Typography) */}
          <Link href="/" className="flex items-center gap-3.5 group">
            <div className="w-12 h-12 rounded-lg bg-[#0C3B2E] flex items-center justify-center text-[#D99B26] shadow-md border border-[#0C3B2E] group-hover:scale-105 transition-transform shrink-0">
              <span className="font-serif font-black text-2xl tracking-tighter">M</span>
            </div>
            <div className="flex flex-col">
              <span className="text-2xl font-serif font-black tracking-wider text-[#0C3B2E] leading-none">
                MAFED
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#D99B26] leading-tight mt-0.5">
                Public School
              </span>
              <span className="text-[8.5px] font-medium uppercase tracking-[0.18em] text-slate-400 leading-none hidden sm:block mt-0.5">
                Inspiring Excellence • Nurturing Character
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center space-x-7 text-[13px] font-bold tracking-wider text-slate-700 uppercase">
            <Link
              href="/"
              className="text-[#0C3B2E] border-b-2 border-[#0C3B2E] pb-1 transition-colors"
            >
              Home
            </Link>

            <a href="#about" className="hover:text-[#0C3B2E] pb-1 transition-colors">
              About Us
            </a>

            {/* Academics Dropdown */}
            <div
              className="relative py-2"
              onMouseEnter={() => setAcademicsOpen(true)}
              onMouseLeave={() => setAcademicsOpen(false)}
            >
              <button
                type="button"
                className="flex items-center gap-1 hover:text-[#0C3B2E] transition-colors uppercase font-bold"
              >
                <span>Academics</span>
                <ChevronDown className="w-3.5 h-3.5" />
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
                  <a
                    href="#facilities"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Laboratories &amp; Smart Classrooms
                  </a>
                </div>
              )}
            </div>

            {/* Admissions Dropdown */}
            <div
              className="relative py-2"
              onMouseEnter={() => setAdmissionsOpen(true)}
              onMouseLeave={() => setAdmissionsOpen(false)}
            >
              <button
                type="button"
                className="flex items-center gap-1 hover:text-[#0C3B2E] transition-colors uppercase font-bold"
              >
                <span>Admissions</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {admissionsOpen && (
                <div className="absolute top-full left-0 w-64 bg-white rounded-lg shadow-xl border border-slate-100 py-2 z-50 normal-case">
                  {isAdmissionOpen ? (
                    <Link
                      href="/admissions/apply"
                      className="block px-4 py-2 text-xs font-semibold text-[#0C3B2E] bg-emerald-50/60 hover:bg-emerald-50"
                    >
                      Apply for 2025–2026 Online →
                    </Link>
                  ) : (
                    <div className="px-4 py-2 text-xs font-medium text-slate-400 bg-slate-50 cursor-not-allowed">
                      Admissions Currently Closed
                    </div>
                  )}
                  <Link
                    href="/admissions/status"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Track Application Status
                  </Link>
                  <a
                    href="#admissions-callout"
                    className="block px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#0C3B2E]"
                  >
                    Admission Criteria &amp; Dates
                  </a>
                </div>
              )}
            </div>

            {/* Facilities Dropdown */}
            <div
              className="relative py-2"
              onMouseEnter={() => setFacilitiesOpen(true)}
              onMouseLeave={() => setFacilitiesOpen(false)}
            >
              <button
                type="button"
                className="flex items-center gap-1 hover:text-[#0C3B2E] transition-colors uppercase font-bold"
              >
                <span>Facilities</span>
                <ChevronDown className="w-3.5 h-3.5" />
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
                    School Transport Fleet
                  </a>
                </div>
              )}
            </div>

            <a href="#gallery" className="hover:text-[#0C3B2E] pb-1 transition-colors">
              Gallery
            </a>

            <a href="#contact" className="hover:text-[#0C3B2E] pb-1 transition-colors">
              Contact Us
            </a>
          </nav>

          {/* Desktop Right Utilities */}
          <div className="hidden lg:flex items-center space-x-4">
            {/* Search Icon */}
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              className="p-2 text-slate-600 hover:text-[#0C3B2E] hover:bg-slate-50 rounded-full transition-colors"
              aria-label="Search"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Dynamic Admission CTA in Navbar */}
            {isAdmissionOpen ? (
              <Link href="/admissions/apply">
                <Button
                  variant="gold"
                  size="sm"
                  className="font-bold uppercase tracking-wider text-xs shadow-stitch-gold px-5"
                >
                  Apply Now
                </Button>
              </Link>
            ) : (
              <div className="px-3.5 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold flex items-center gap-1.5 select-none">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Admissions Closed</span>
              </div>
            )}
          </div>

          {/* Mobile Right Controls: Only ONE Login Button & Hamburger */}
          <div className="flex lg:hidden items-center space-x-3">
            <Link href="/login">
              <Button variant="primary" size="sm" className="text-xs px-3 py-1 font-bold">
                Login
              </Button>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-slate-700 hover:text-[#0C3B2E]"
              aria-label="Toggle navigation"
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
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-5 pt-3 pb-8 space-y-4 shadow-2xl">
          <div className="flex flex-col space-y-3 font-semibold text-sm text-slate-800">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="text-[#0C3B2E] font-bold"
            >
              Home
            </Link>
            <a
              href="#about"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E]"
            >
              About Us
            </a>
            <a
              href="#academics"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E]"
            >
              Academics &amp; Streams
            </a>
            <a
              href="#facilities"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E]"
            >
              Facilities
            </a>
            <a
              href="#gallery"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E]"
            >
              Gallery
            </a>
            <a
              href="#contact"
              onClick={() => setMobileMenuOpen(false)}
              className="hover:text-[#0C3B2E]"
            >
              Contact Us
            </a>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col space-y-2">
            {isAdmissionOpen ? (
              <Link href="/admissions/apply" onClick={() => setMobileMenuOpen(false)}>
                <Button variant="gold" className="w-full text-xs font-bold uppercase shadow-sm">
                  Apply for Admission 2025–2026
                </Button>
              </Link>
            ) : (
              <div className="w-full py-2.5 px-4 bg-slate-100 rounded-lg text-center text-xs font-medium text-slate-600 border border-slate-200">
                Admissions are currently closed.
              </div>
            )}
            <Link href="/login" onClick={() => setMobileMenuOpen(false)}>
              <Button variant="primary" className="w-full text-xs font-bold uppercase">
                Login
              </Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
