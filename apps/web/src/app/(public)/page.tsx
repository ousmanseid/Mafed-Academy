'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { QrCode, Receipt, ArrowRight, ShieldCheck, GraduationCap, CheckCircle } from 'lucide-react';
import { HeroSection } from '../../components/landing/hero-section';
import { ProgramsSection } from '../../components/landing/programs-section';
import { AnnouncementsFeed } from '../../components/landing/announcements-feed';
import { Heading, Text } from '../../components/ui/typography';
import { Button } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';

export default function PublicLandingPage() {
  const [lang] = useState<'en' | 'am'>('en');

  return (
    <div className="space-y-0">
      {/* 1. Hero Section matching Stitch Reference */}
      <HeroSection currentLang={lang} />

      {/* 2. Rapid Public Verification Bar */}
      <section className="bg-stitch-primary-900 border-y border-stitch-primary-700 py-6 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-center md:text-left">
              <div className="w-10 h-10 rounded-lg bg-stitch-gold/20 flex items-center justify-center text-stitch-gold shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-white font-heading">
                  Official Public Verification Services
                </h4>
                <p className="text-xs text-stitch-primary-200">
                  Instant tamper-proof cryptographic verification for MAFED student credentials and ETB invoices.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Link href="/verify/id-card/sample">
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-transparent border-stitch-primary-300 text-white hover:bg-stitch-primary-800 text-xs"
                  leftIcon={<QrCode className="w-3.5 h-3.5 text-stitch-gold" />}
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

      {/* 3. Academic Programs & Stream Highlights */}
      <ProgramsSection currentLang={lang} />

      {/* 4. 5-Step Admissions Overview Banner */}
      <section className="py-16 bg-gradient-to-r from-stitch-primary to-stitch-primary-900 text-white relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(#d99b2615_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <Badge variant="gold" size="sm">
                Simplified 5-Step Enrollment
              </Badge>
              <Heading level="h2" className="text-white">
                Begin Your Journey With MAFED Academy Today
              </Heading>
              <Text variant="body" className="text-stitch-primary-100">
                Our paperless admissions process streamlines guardian registration, student profile creation, stream allocation, and prospective fee payment via Telebirr and CBE-Birr.
              </Text>
              <div className="space-y-2 text-sm text-stitch-primary-100">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-stitch-gold shrink-0" />
                  <span>Step 1: Guardian & Student Details with National ID verification</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-stitch-gold shrink-0" />
                  <span>Step 2: Stream Selection (Natural or Social Sciences) & Target Grade</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-stitch-gold shrink-0" />
                  <span>Step 3: Direct PDF Transcript & Birth Certificate Document Upload</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-stitch-gold shrink-0" />
                  <span>Step 4: Admission Fee Order & Payment Confirmation (ETB)</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-stitch-gold shrink-0" />
                  <span>Step 5: Instant Tracking Code & Status Verification</span>
                </div>
              </div>
              <div className="pt-2">
                <Link href="/admissions/apply">
                  <Button
                    variant="gold"
                    size="lg"
                    className="font-bold shadow-stitch-gold"
                    rightIcon={<ArrowRight className="w-5 h-5 ml-1" />}
                  >
                    Start 5-Step Application Now
                  </Button>
                </Link>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-8 border border-white/20 text-white space-y-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-stitch-gold flex items-center justify-center text-stitch-primary">
                  <GraduationCap className="w-7 h-7" />
                </div>
                <div>
                  <h4 className="text-lg font-bold font-heading">Admissions Desk Hotline</h4>
                  <p className="text-xs text-stitch-primary-200">Bilingual Support Available (EN/AM)</p>
                </div>
              </div>
              <p className="text-sm text-stitch-primary-100 leading-relaxed">
                Need guidance choosing between Natural and Social sciences? Our academic counseling team is ready to assist guardians and prospective students.
              </p>
              <div className="pt-4 border-t border-white/10 grid grid-cols-2 gap-4 text-center">
                <div className="bg-white/5 rounded-lg p-3">
                  <span className="block text-xs text-stitch-primary-200">Phone Hotline</span>
                  <span className="text-sm font-bold text-stitch-gold">+251 11 654 3210</span>
                </div>
                <div className="bg-white/5 rounded-lg p-3">
                  <span className="block text-xs text-stitch-primary-200">Inquiry Email</span>
                  <span className="text-sm font-bold text-stitch-gold">admissions@mafed.edu.et</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Institutional Announcements Noticeboard */}
      <AnnouncementsFeed currentLang={lang} />
    </div>
  );
}
