'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Menu, X, Globe, Shield, GraduationCap, ChevronDown } from 'lucide-react';
import { Button } from '../ui/button';

export interface PublicHeaderProps {
  currentLang?: 'en' | 'am';
  onLanguageChange?: (lang: 'en' | 'am') => void;
}

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  currentLang = 'en',
  onLanguageChange,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [verifyDropdownOpen, setVerifyDropdownOpen] = useState(false);

  const toggleLanguage = () => {
    const nextLang = currentLang === 'en' ? 'am' : 'en';
    if (onLanguageChange) {
      onLanguageChange(nextLang);
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-stitch-border bg-white/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Brand Logo & Name */}
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-11 h-11 rounded-xl bg-stitch-primary flex items-center justify-center text-stitch-gold shadow-stitch-card group-hover:scale-105 transition-transform">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-xl font-extrabold tracking-tight text-stitch-primary font-heading">
                MAFED ACADEMY
              </span>
              <span className="block text-xs font-semibold uppercase tracking-wider text-stitch-gold-700">
                {currentLang === 'am' ? 'የትምህርት መረጃ አያያዝ ሥርዓት' : 'Excellence & Discipline'}
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center space-x-6 text-sm font-medium text-stitch-slate-body">
            <Link href="/" className="hover:text-stitch-primary transition-colors">
              {currentLang === 'am' ? 'ዋና ገጽ' : 'Home'}
            </Link>
            <Link href="/#programs" className="hover:text-stitch-primary transition-colors">
              {currentLang === 'am' ? 'የትምህርት ክፍሎች' : 'Academic Programs'}
            </Link>
            <Link href="/admissions/apply" className="hover:text-stitch-primary transition-colors">
              {currentLang === 'am' ? 'ምዝገባ' : 'Admissions'}
            </Link>
            <Link href="/admissions/status" className="hover:text-stitch-primary transition-colors">
              {currentLang === 'am' ? 'የማመልከቻ ሁኔታ' : 'Track Application'}
            </Link>

            {/* Verification Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setVerifyDropdownOpen(!verifyDropdownOpen)}
                className="flex items-center gap-1 hover:text-stitch-primary transition-colors py-2"
                aria-expanded={verifyDropdownOpen}
              >
                <span>{currentLang === 'am' ? 'ማረጋገጫ' : 'Verification'}</span>
                <ChevronDown className="w-4 h-4 text-slate-400" />
              </button>
              {verifyDropdownOpen && (
                <div className="absolute right-0 mt-1 w-48 rounded-xl bg-white shadow-stitch-card border border-stitch-border p-2 z-50">
                  <Link
                    href="/verify/id-card/sample"
                    onClick={() => setVerifyDropdownOpen(false)}
                    className="block px-3 py-2 text-xs font-medium text-stitch-slate-dark rounded-lg hover:bg-slate-50 hover:text-stitch-primary"
                  >
                    Digital ID Card
                  </Link>
                  <Link
                    href="/verify/receipt/sample"
                    onClick={() => setVerifyDropdownOpen(false)}
                    className="block px-3 py-2 text-xs font-medium text-stitch-slate-dark rounded-lg hover:bg-slate-50 hover:text-stitch-primary"
                  >
                    ETB Receipt
                  </Link>
                </div>
              )}
            </div>

            <Link href="/#announcements" className="hover:text-stitch-primary transition-colors">
              {currentLang === 'am' ? 'ማስታወቂያዎች' : 'Noticeboard'}
            </Link>
          </nav>

          {/* Desktop Actions */}
          <div className="hidden md:flex items-center gap-3">
            {/* Language Toggle (UP-7) */}
            <button
              type="button"
              onClick={toggleLanguage}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stitch-border text-xs font-semibold text-stitch-slate-body hover:bg-stitch-surface-muted transition-colors"
              title="Toggle Language / ቋንቋ ቀይር"
            >
              <Globe className="w-3.5 h-3.5 text-stitch-gold-600" />
              <span>{currentLang === 'en' ? 'አማርኛ' : 'English'}</span>
            </button>

            <Link href="/admissions/apply">
              <Button variant="gold" size="sm">
                {currentLang === 'am' ? 'አሁን ይመዝገቡ' : 'Apply Now'}
              </Button>
            </Link>

            <Link href="/login">
              <Button variant="primary" size="sm" leftIcon={<Shield className="w-3.5 h-3.5" />}>
                {currentLang === 'am' ? 'የመግቢያ በር' : 'Portal Sign In'}
              </Button>
            </Link>
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={toggleLanguage}
              className="p-2 text-xs font-semibold text-stitch-slate-body"
            >
              {currentLang === 'en' ? 'አማ' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-stitch-primary hover:bg-stitch-surface-muted rounded-lg"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-stitch-border bg-white px-4 pt-3 pb-6 space-y-3">
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-semibold text-stitch-primary"
          >
            Home
          </Link>
          <Link
            href="/#programs"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-stitch-slate-body"
          >
            Academic Programs
          </Link>
          <Link
            href="/admissions/apply"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-stitch-slate-body"
          >
            Admissions Application
          </Link>
          <Link
            href="/admissions/status"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-stitch-slate-body"
          >
            Track Status
          </Link>
          <Link
            href="/verify/id-card/sample"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-stitch-slate-body"
          >
            Verify Digital ID
          </Link>
          <Link
            href="/verify/receipt/sample"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-stitch-slate-body"
          >
            Verify ETB Receipt
          </Link>
          <Link
            href="/#announcements"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-base font-medium text-stitch-slate-body"
          >
            Noticeboard
          </Link>
          <div className="pt-3 border-t border-stitch-border flex flex-col gap-2">
            <Link href="/admissions/apply" onClick={() => setMobileMenuOpen(false)}>
              <Button variant="gold" className="w-full">
                Apply Now
              </Button>
            </Link>
            <Link href="/login" onClick={() => setMobileMenuOpen(false)}>
              <Button variant="primary" className="w-full" leftIcon={<Shield className="w-4 h-4" />}>
                Portal Sign In
              </Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
