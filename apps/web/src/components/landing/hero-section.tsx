import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, ShieldCheck, Sparkles, Search } from 'lucide-react';
import { Button } from '../ui/button';
import { Heading, Text } from '../ui/typography';
import { Badge } from '../ui/badge';

export interface HeroSectionProps {
  currentLang?: 'en' | 'am';
}

export const HeroSection: React.FC<HeroSectionProps> = ({ currentLang = 'en' }) => {
  const isAmharic = currentLang === 'am';

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-stitch-surface via-stitch-surface-muted to-white py-16 sm:py-24 border-b border-stitch-border">
      {/* Decorative background grid subtle overlay */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#0c3b2e08_1px,transparent_1px),linear-gradient(to_bottom,#0c3b2e08_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto space-y-6">
          {/* Institutional Badge */}
          <div className="inline-flex items-center">
            <Badge variant="gold" size="md" dot>
              <span className="flex items-center gap-1.5 font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-stitch-gold-700" />
                {isAmharic
                  ? 'የ 2017/2018 የትምህርት ዘመን • ምዝገባ ተጀምሯል'
                  : '2026/2027 Academic Year • Admissions Open'}
              </span>
            </Badge>
          </div>

          {/* Main Title */}
          <Heading level="h1" isAmharic={isAmharic} className="text-balance">
            {isAmharic ? (
              <>
                በከፍተኛ የትምህርት ጥራትና በስነ-ምግባር የታነጹ{' '}
                <span className="text-stitch-gold-600 underline decoration-stitch-gold decoration-4 underline-offset-8">
                  የነገ መሪዎችን
                </span>{' '}
                ማፍራት
              </>
            ) : (
              <>
                Empowering Next-Generation Leaders Through{' '}
                <span className="text-stitch-gold-600 underline decoration-stitch-gold decoration-4 underline-offset-8">
                  Academic Rigor
                </span>{' '}
                & Character
              </>
            )}
          </Heading>

          {/* Lead Description */}
          <Text variant="lead" isAmharic={isAmharic} className="text-balance">
            {isAmharic
              ? 'ማፌድ አካዳሚ ከአዲስ አበባ ትምህርት ቢሮ እውቅና የተሰጠው፣ ከ 9ኛ እስከ 12ኛ ክፍል የተሟላ የተፈጥሮና ማህበራዊ ሳይንስ ትምህርትን በዘመናዊ የቴክኖሎጂ አሰራር የሚያቀርብ ተቋም ነው።'
              : 'MAFED Academy delivers accredited secondary education (Grades 9–12) in Addis Ababa, offering comprehensive Natural and Social Science curricula backed by transparent institutional governance.'}
          </Text>

          {/* Action CTAs */}
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/admissions/apply" className="w-full sm:w-auto">
              <Button
                variant="gold"
                size="lg"
                className="w-full sm:w-auto text-base shadow-stitch-gold font-bold"
                rightIcon={<ArrowRight className="w-5 h-5 ml-1" />}
              >
                {isAmharic ? 'አዲስ ማመልከቻ ያስገቡ' : 'Begin Online Admission'}
              </Button>
            </Link>

            <Link href="/admissions/status" className="w-full sm:w-auto">
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:w-auto text-base font-semibold"
                leftIcon={<Search className="w-4 h-4 mr-1 text-stitch-primary" />}
              >
                {isAmharic ? 'የማመልከቻ ሁኔታን ይከታተሉ' : 'Track Application'}
              </Button>
            </Link>
          </div>

          {/* Trust Guarantees */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-y-2 gap-x-6 text-xs text-stitch-slate-muted">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-stitch-primary shrink-0" />
              100% MoE Curricula Aligned
            </span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-stitch-gold-600 shrink-0" />
              Secure Digital Documents & QR Verification
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-stitch-primary shrink-0" />
              Direct Telebirr / CBE-Birr Integration
            </span>
          </div>
        </div>

        {/* 4 Feature Cards Grid */}
        <div className="mt-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white rounded-xl p-6 border border-stitch-border shadow-stitch-card border-t-4 border-t-stitch-primary hover:shadow-stitch-hover transition-shadow">
            <div className="text-3xl font-extrabold text-stitch-primary font-heading">100%</div>
            <div className="text-sm font-semibold text-stitch-slate-dark mt-1">
              National Exam Pass Rate
            </div>
            <p className="text-xs text-stitch-slate-muted mt-2">
              Consistent record of university entrance exam excellence in Natural & Social streams.
            </p>
          </div>

          <div className="bg-white rounded-xl p-6 border border-stitch-border shadow-stitch-card border-t-4 border-t-stitch-gold hover:shadow-stitch-hover transition-shadow">
            <div className="text-3xl font-extrabold text-stitch-gold-600 font-heading">1 : 25</div>
            <div className="text-sm font-semibold text-stitch-slate-dark mt-1">
              Max Student-Teacher Ratio
            </div>
            <p className="text-xs text-stitch-slate-muted mt-2">
              Strict classroom capacity caps ensuring individualized mentoring and attention.
            </p>
          </div>

          <div className="bg-white rounded-xl p-6 border border-stitch-border shadow-stitch-card border-t-4 border-t-stitch-primary hover:shadow-stitch-hover transition-shadow">
            <div className="text-3xl font-extrabold text-stitch-primary font-heading">Grades 9–12</div>
            <div className="text-sm font-semibold text-stitch-slate-dark mt-1">
              Comprehensive High School
            </div>
            <p className="text-xs text-stitch-slate-muted mt-2">
              Structured dual semesters with rigorous assessment policies and continuous evaluation.
            </p>
          </div>

          <div className="bg-white rounded-xl p-6 border border-stitch-border shadow-stitch-card border-t-4 border-t-stitch-gold hover:shadow-stitch-hover transition-shadow">
            <div className="text-3xl font-extrabold text-stitch-gold-600 font-heading">Digital</div>
            <div className="text-sm font-semibold text-stitch-slate-dark mt-1">
              Institutional SMIS Portal
            </div>
            <p className="text-xs text-stitch-slate-muted mt-2">
              Real-time gradebooks, dynamic student ID cards, automated fee billing, and parent alerts.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
