'use client';

import React, { useState } from 'react';
import Link from '@/components/ui/link';
import Image from 'next/image';
import { MapPin, Mail } from 'lucide-react';
import { SCHOOL_EMAIL } from '@/lib/school-contact';
import { LEGAL_DOCUMENTS, LegalText, type LegalDocumentId } from '../landing/legal-content';
import { NewsletterForm } from '../landing/newsletter-form';
import { siteButtonClass } from '../landing/site-button';
import { SiteDialog } from '../landing/site-dialog';
import { SocialLinks } from '../landing/social-links';

const OFFICIAL_EMAIL = SCHOOL_EMAIL;
const CAMPUS_ADDRESS = 'Bole Bulbula, Addis Ababa, Ethiopia';

export const PublicFooter: React.FC = () => {
  const [legal, setLegal] = useState<LegalDocumentId | null>(null);

  // The links stay real links (/terms, /privacy), so opening them in a new tab still works.
  const openLegal = (event: React.MouseEvent, id: LegalDocumentId) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    setLegal(id);
  };

  return (
    <footer data-print-hide className="bg-[#07102E] text-slate-300 font-sans border-t-4 border-[#540518]">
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

            <SocialLinks tone="dark" />
          </div>

          {/* Column 2: Quick Links */}
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Quick Links
            </h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/" className="inline-block py-1 hover:text-white transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/#about" className="inline-block py-1 hover:text-white transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/#academics" className="inline-block py-1 hover:text-white transition-colors">
                  Academics
                </Link>
              </li>
              <li>
                <Link href="/#facilities" className="inline-block py-1 hover:text-white transition-colors">
                  Facilities
                </Link>
              </li>
              <li>
                <Link href="/admissions/apply" className="inline-block py-1 hover:text-white transition-colors">
                  Admissions
                </Link>
              </li>
              <li>
                <Link href="/news" className="inline-block py-1 hover:text-white transition-colors">
                  News &amp; Events
                </Link>
              </li>
              <li>
                <Link href="/contact" className="inline-block py-1 hover:text-white transition-colors">
                  Contact Us
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Information */}
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Information
            </h2>
            <ul className="space-y-1 text-[13px]">
              <li>
                <Link href="/#about" className="inline-block py-1 hover:text-white transition-colors">
                  Our Campus
                </Link>
              </li>
              <li>
                <Link href="/admissions/status" className="inline-block py-1 hover:text-white transition-colors">
                  Application Status
                </Link>
              </li>
              <li>
                <Link href="/gallery" className="inline-block py-1 hover:text-white transition-colors">
                  Photo Gallery
                </Link>
              </li>
              <li>
                <Link href="/vacancies/track" className="inline-block py-1 hover:text-white transition-colors">
                  Career Opportunities
                </Link>
              </li>
              <li>
                <Link href="/login" className="inline-block py-1 hover:text-white transition-colors">
                  SMIS Portal Login
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Contact Us */}
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Contact Us
            </h2>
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
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-[#DFB478]">
              Newsletter
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              School news, admissions updates and official announcements by email.
            </p>
            <NewsletterForm onOpenPrivacy={() => setLegal('privacy')} />
          </div>
        </div>
      </div>

      {/* Bottom Copyright & Legal Strip */}
      <div className="border-t border-white/10 py-5 text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>© 2026 MAFED Academy · {CAMPUS_ADDRESS}</div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <Link
              href="/privacy"
              aria-haspopup="dialog"
              onClick={(e) => openLegal(e, 'privacy')}
              className="inline-block py-1 hover:text-white transition-colors"
            >
              Privacy Policy
            </Link>
            <span aria-hidden="true">•</span>
            <Link
              href="/terms"
              aria-haspopup="dialog"
              onClick={(e) => openLegal(e, 'terms')}
              className="inline-block py-1 hover:text-white transition-colors"
            >
              Terms &amp; Conditions
            </Link>
            <span aria-hidden="true">•</span>
            <Link href="/login" className="hover:text-[#DFB478] transition-colors">
              Portal Access
            </Link>
          </div>
        </div>
      </div>

      {legal && (
        <SiteDialog
          size="large"
          eyebrow="Mafed Academy"
          title={LEGAL_DOCUMENTS[legal].title}
          onClose={() => setLegal(null)}
          footer={
            <div className="flex justify-end">
              <button type="button" onClick={() => setLegal(null)} className={siteButtonClass}>
                Close
              </button>
            </div>
          }
        >
          <LegalText id={legal} />
        </SiteDialog>
      )}
    </footer>
  );
};
