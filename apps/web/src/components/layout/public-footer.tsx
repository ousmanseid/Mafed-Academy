'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { MapPin, Mail, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { SCHOOL_EMAIL } from '@/lib/school-contact';

const OFFICIAL_EMAIL = SCHOOL_EMAIL;
const CAMPUS_ADDRESS = 'Bole Bulbula, Addis Ababa, Ethiopia';

const FacebookIcon = () => (
  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const InstagramIcon = () => (
  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
  </svg>
);

const YoutubeIcon = () => (
  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

const LinkedinIcon = () => (
  <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
    <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
  </svg>
);

export const PublicFooter: React.FC = () => {
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);
  const [subscribedMessage, setSubscribedMessage] = useState<string | null>(null);
  const [subscribeError, setSubscribeError] = useState<string | null>(null);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subscribing) return;

    const cleanEmail = newsletterEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSubscribedMessage(null);
      setSubscribeError('Please enter a valid email address.');
      return;
    }

    setSubscribing(true);
    setSubscribeError(null);
    setSubscribedMessage(null);

    try {
      const res = await fetch('/api/v1/public/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setSubscribeError(
          data?.message ||
            data?.error?.message ||
            `Subscription failed. Please email ${OFFICIAL_EMAIL}.`,
        );
        return;
      }
      setSubscribedMessage(
        data.message || `Subscribed ${cleanEmail}. A confirmation email has been sent.`,
      );
      setNewsletterEmail('');
    } catch {
      setSubscribeError(`Unable to reach server. Please email ${OFFICIAL_EMAIL}.`);
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <footer className="bg-[#07102E] text-slate-300 font-sans border-t-4 border-[#540518]">
      {/* Main 5-Column Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 lg:gap-8">
          {/* Column 1: Brand & Social */}
          <div className="space-y-4 lg:col-span-1">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-11 h-12 relative flex items-center justify-center shrink-0">
                <Image
                  src="/images/mafed-crest.png"
                  alt="MAFED Academy Crest"
                  width={44}
                  height={48}
                  className="object-contain group-hover:scale-105 transition-transform"
                />
              </div>
              <div className="flex flex-col">
                <span className="text-xl font-serif font-bold tracking-wider text-white leading-none">
                  MAFED
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#DFB478] leading-tight mt-0.5">
                  Academy
                </span>
              </div>
            </Link>

            <p className="text-xs text-slate-400 leading-relaxed">
              Nurturing young minds through holistic education, academic rigor, and moral integrity at Bole Bulbula, Addis Ababa, Ethiopia.
            </p>

            {/* Social Icons */}
            <div className="flex items-center space-x-2 pt-2">
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noreferrer"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-[#540518] text-slate-300 hover:text-[#DFB478] flex items-center justify-center transition-colors"
                aria-label="Facebook"
              >
                <FacebookIcon />
              </a>
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noreferrer"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-[#540518] text-slate-300 hover:text-[#DFB478] flex items-center justify-center transition-colors"
                aria-label="Instagram"
              >
                <InstagramIcon />
              </a>
              <a
                href="https://youtube.com"
                target="_blank"
                rel="noreferrer"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-[#540518] text-slate-300 hover:text-[#DFB478] flex items-center justify-center transition-colors"
                aria-label="YouTube"
              >
                <YoutubeIcon />
              </a>
              <a
                href="https://linkedin.com"
                target="_blank"
                rel="noreferrer"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-[#540518] text-slate-300 hover:text-[#DFB478] flex items-center justify-center transition-colors"
                aria-label="LinkedIn"
              >
                <LinkedinIcon />
              </a>
            </div>
          </div>

          {/* Column 2: Quick Links */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Quick Links
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/" className="hover:text-white transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/#about" className="hover:text-white transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/#academics" className="hover:text-white transition-colors">
                  Academics
                </Link>
              </li>
              <li>
                <Link href="/#facilities" className="hover:text-white transition-colors">
                  Facilities
                </Link>
              </li>
              <li>
                <Link href="/admissions/apply" className="hover:text-white transition-colors">
                  Admissions
                </Link>
              </li>
              <li>
                <Link href="/#announcements" className="hover:text-white transition-colors">
                  News &amp; Events
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-white transition-colors">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Information */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Information
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/#about" className="hover:text-white transition-colors">
                  Our Campus
                </Link>
              </li>
              <li>
                <Link href="/admissions/status" className="hover:text-white transition-colors">
                  Application Status
                </Link>
              </li>
              <li>
                <Link href="/gallery" className="hover:text-white transition-colors">
                  Photo Gallery
                </Link>
              </li>
              <li>
                <Link href="/vacancies/track" className="hover:text-white transition-colors">
                  Career Opportunities
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-white transition-colors">
                  SMIS Portal Login
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Contact Us */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Contact Us
            </h4>
            <div className="space-y-3 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#DFB478] shrink-0 mt-0.5" />
                <div>
                  <span className="block font-medium text-white">Bole Bulbula</span>
                  <span className="text-[11px] text-slate-400 block">Addis Ababa, Ethiopia</span>
                </div>
              </div>
              <div className="flex items-start gap-2.5 pt-1">
                <Mail className="w-4 h-4 text-[#DFB478] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block font-semibold">
                    Official Email
                  </span>
                  <a
                    href={`mailto:${OFFICIAL_EMAIL}`}
                    className="text-white hover:text-[#DFB478] font-semibold transition-colors block break-all"
                  >
                    {OFFICIAL_EMAIL}
                  </a>
                  <div className="pt-2">
                    <Link
                      href="/contact"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#540518] hover:bg-[#3D0311] text-white font-bold text-[10px] uppercase tracking-wider transition-colors border border-white/15"
                    >
                      <Mail className="w-3 h-3 text-[#DFB478]" />
                      <span>Contact Page</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Column 5: Newsletter */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Newsletter
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Subscribe for academic notices, admissions updates, and official school announcements.
            </p>

            {subscribedMessage ? (
              <div className="p-3 bg-[#0B1843] border border-[#DFB478]/40 rounded-lg text-xs text-slate-100 space-y-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#DFB478] shrink-0 mt-0.5" />
                  <span>{subscribedMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubscribedMessage(null)}
                  className="text-[11px] text-[#DFB478] hover:underline font-semibold cursor-pointer"
                >
                  Subscribe another email
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <form onSubmit={handleSubscribe} noValidate className="flex items-center">
                  <input
                    type="email"
                    required
                    aria-label="Newsletter email address"
                    placeholder="Your email address"
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    disabled={subscribing}
                    className="w-full bg-white/10 border border-white/20 text-white placeholder-slate-400 px-3 py-2 text-xs rounded-l-md focus:outline-none focus:border-[#DFB478]"
                  />
                  <button
                    type="submit"
                    disabled={subscribing}
                    aria-label="Subscribe to newsletter"
                    className="bg-[#DFB478] hover:bg-[#caa065] text-[#0B1843] border border-[#DFB478] px-3 py-2 rounded-r-md transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
                {subscribeError && (
                  <p role="alert" className="text-[11px] text-amber-300 flex items-start gap-1.5 leading-snug">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{subscribeError}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Copyright & Legal Strip */}
      <div className="border-t border-white/10 py-5 text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>© 2026 MAFED Academy · {CAMPUS_ADDRESS}</div>
          <div className="flex items-center space-x-6">
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy Policy
            </Link>
            <span>•</span>
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms &amp; Conditions
            </Link>
            <span>•</span>
            <Link href="/login" className="hover:text-[#DFB478] transition-colors">
              Portal Access
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
