'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { QrCode, Receipt, ShieldCheck } from 'lucide-react';
import { HeroSection } from '../../components/landing/hero-section';
import { WelcomeSection } from '../../components/landing/welcome-section';
import { AcademicsSection } from '../../components/landing/academics-section';
import { FacilitiesSection } from '../../components/landing/facilities-section';
import { StudentLifeSection } from '../../components/landing/student-life-section';
import { AdmissionsBanner } from '../../components/landing/admissions-banner';
import { AnnouncementsFeed } from '../../components/landing/announcements-feed';
import { Button } from '../../components/ui/button';

export default function PublicLandingPage() {
  const [lang] = useState<'en' | 'am'>('en');

  return (
    <div className="space-y-0 bg-[#FDFBF7]">
      {/* 1. Hero Section matching Stitch Reference (Empowering Education, Building Futures + 5-Feature Bar) */}
      <HeroSection currentLang={lang} />

      {/* 2. Welcome to Mafed School Management System Section */}
      <WelcomeSection />

      {/* 3. Academics Section (Explore. Learn. Excel. + 2x2 Feature Grid + Holistic Growth) */}
      <AcademicsSection />

      {/* 4. Facilities Section (World-Class Infrastructure + 4 Photo Cards) */}
      <FacilitiesSection />

      {/* 5. Student Life / Gallery Section (Learning Beyond Classrooms) */}
      <StudentLifeSection />

      {/* 6. Admissions Banner Ribbon (Admissions Open for Academic Year 2025–2026) */}
      <AdmissionsBanner />

      {/* 7. Official Public Verification Ribbon (Cryptographic QR & Receipt Check) */}
      <section className="bg-[#08261E] border-y border-white/10 py-6 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-center md:text-left">
              <div className="w-10 h-10 rounded-lg bg-[#D99B26]/20 flex items-center justify-center text-[#D99B26] shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white font-sans tracking-tight">
                  Official Public Verification Services
                </h4>
                <p className="text-xs text-slate-300">
                  Instant tamper-proof cryptographic verification for MAFED student digital credentials and official ETB payment receipts.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Link href="/verify/id-card/sample">
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-transparent border-slate-400 text-white hover:bg-white/10 text-xs"
                  leftIcon={<QrCode className="w-3.5 h-3.5 text-[#D99B26]" />}
                >
                  Verify Student ID
                </Button>
              </Link>
              <Link href="/verify/receipt/sample">
                <Button
                  variant="gold"
                  size="sm"
                  className="text-xs font-semibold"
                  leftIcon={<Receipt className="w-3.5 h-3.5" />}
                >
                  Verify ETB Receipt
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Institutional Announcements Noticeboard */}
      <div id="announcements">
        <AnnouncementsFeed currentLang={lang} />
      </div>
    </div>
  );
}
