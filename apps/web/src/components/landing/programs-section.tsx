import React, { useState } from 'react';
import Link from '@/components/ui/link';
import { Microscope, BookOpen, Layers, CheckCircle2, ArrowRight } from 'lucide-react';
import { Heading, Text } from '../ui/typography';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/card';
import { Badge } from '../ui/badge';

export interface ProgramsSectionProps {
  currentLang?: 'en' | 'am';
}

export const ProgramsSection: React.FC<ProgramsSectionProps> = ({ currentLang = 'en' }) => {
  const [selectedStream, setSelectedStream] = useState<'all' | 'natural' | 'social'>('all');
  const isAmharic = currentLang === 'am';

  return (
    <section id="programs" className="py-16 sm:py-24 bg-white border-b border-stitch-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <Badge variant="primary" size="sm">
            {isAmharic ? 'የትምህርት ዘርፎች' : 'Secondary Curriculum (Grades 9–12)'}
          </Badge>
          <Heading level="h2" isAmharic={isAmharic}>
            {isAmharic
              ? 'የተሟላ የሁለተኛ ደረጃ የትምህርት ፕሮግራሞች'
              : 'Rigorous Academic Programs & Specialized Streams'}
          </Heading>
          <Text variant="lead" isAmharic={isAmharic}>
            {isAmharic
              ? 'በሀገራዊ የትምህርት መመሪያ መሰረት የተዘጋጁ የተፈጥሮና ማህበራዊ ሳይንስ ዘርፎች ለዩኒቨርሲቲ ዝግጅት።'
              : 'Aligned with the Ethiopian National Curriculum Framework, designed to prepare students for top-tier university entrance and international scholarship standards.'}
          </Text>

          {/* Stream Filter Toggle */}
          <div className="inline-flex rounded-lg border border-stitch-border p-1 bg-stitch-surface-muted gap-1">
            <button
              type="button"
              onClick={() => setSelectedStream('all')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                selectedStream === 'all'
                  ? 'bg-stitch-primary text-white shadow-sm'
                  : 'text-stitch-slate-body hover:text-stitch-primary'
              }`}
            >
              All Programs
            </button>
            <button
              type="button"
              onClick={() => setSelectedStream('natural')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                selectedStream === 'natural'
                  ? 'bg-stitch-primary text-white shadow-sm'
                  : 'text-stitch-slate-body hover:text-stitch-primary'
              }`}
            >
              Natural Science
            </button>
            <button
              type="button"
              onClick={() => setSelectedStream('social')}
              className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                selectedStream === 'social'
                  ? 'bg-stitch-primary text-white shadow-sm'
                  : 'text-stitch-slate-body hover:text-stitch-primary'
              }`}
            >
              Social Science
            </button>
          </div>
        </div>

        {/* Programs Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Card 1: General Secondary Foundation (Grades 9-10) */}
          {(selectedStream === 'all' || selectedStream === 'natural' || selectedStream === 'social') && (
            <Card hoverable className="flex flex-col justify-between border-t-4 border-t-stitch-primary">
              <CardHeader
                action={
                  <div className="p-2.5 rounded-lg bg-stitch-primary-50 text-stitch-primary">
                    <Layers className="w-5 h-5" />
                  </div>
                }
              >
                <div className="space-y-1">
                  <Badge variant="neutral" size="sm">
                    Grades 9 – 10
                  </Badge>
                  <CardTitle>Foundation Secondary</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-stitch-slate-body leading-relaxed">
                  Comprehensive core baseline curriculum building critical thinking, scientific inquiry, and language fluency across all disciplines.
                </p>
                <div className="space-y-2 text-xs text-stitch-slate-muted">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>STEM fundamentals: Physics, Chemistry & Biology</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>English and Amharic language excellence</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Information Technology & digital literacy labs</span>
                  </div>
                </div>
              </CardContent>
              <CardFooter>
                <span className="text-xs font-medium text-stitch-slate-muted">Enrollment Open</span>
                <Link href="/admissions/apply?grade=9">
                  <Button variant="outline" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                    Apply Grade 9/10
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          )}

          {/* Card 2: Natural Science Stream (Grades 11-12) */}
          {(selectedStream === 'all' || selectedStream === 'natural') && (
            <Card hoverable className="flex flex-col justify-between border-t-4 border-t-stitch-gold">
              <CardHeader
                action={
                  <div className="p-2.5 rounded-lg bg-amber-50 text-amber-700">
                    <Microscope className="w-5 h-5" />
                  </div>
                }
              >
                <div className="space-y-1">
                  <Badge variant="gold" size="sm">
                    Grades 11 – 12
                  </Badge>
                  <CardTitle>Natural Science Stream</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-stitch-slate-body leading-relaxed">
                  Intensive STEM track dedicated to students pursuing Medicine, Engineering, Architecture, Software Science, and Applied Mathematics.
                </p>
                <div className="space-y-2 text-xs text-stitch-slate-muted">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Advanced Calculus & Analytical Physics</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Modern Wet Lab Biology & Organic Chemistry</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Technical Drawing & Computer Science</span>
                  </div>
                </div>
              </CardContent>
              <CardFooter>
                <span className="text-xs font-medium text-stitch-slate-muted">Limited Capacity</span>
                <Link href="/admissions/apply?stream=NATURAL_SCIENCE">
                  <Button variant="gold" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                    Apply Natural Science
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          )}

          {/* Card 3: Social Science Stream (Grades 11-12) */}
          {(selectedStream === 'all' || selectedStream === 'social') && (
            <Card hoverable className="flex flex-col justify-between border-t-4 border-t-stitch-primary">
              <CardHeader
                action={
                  <div className="p-2.5 rounded-lg bg-stitch-primary-50 text-stitch-primary">
                    <BookOpen className="w-5 h-5" />
                  </div>
                }
              >
                <div className="space-y-1">
                  <Badge variant="primary" size="sm">
                    Grades 11 – 12
                  </Badge>
                  <CardTitle>Social Science Stream</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-stitch-slate-body leading-relaxed">
                  Rigorous humanities track designed for future advocates, economists, diplomats, sociologists, business executives, and civil leaders.
                </p>
                <div className="space-y-2 text-xs text-stitch-slate-muted">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Applied Macro & Micro Economics</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Geopolitics, Ethiopian & African History</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Business Administration & Logic</span>
                  </div>
                </div>
              </CardContent>
              <CardFooter>
                <span className="text-xs font-medium text-stitch-slate-muted">Limited Capacity</span>
                <Link href="/admissions/apply?stream=SOCIAL_SCIENCE">
                  <Button variant="outline" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                    Apply Social Science
                  </Button>
                </Link>
              </CardFooter>
            </Card>
          )}
        </div>
      </div>
    </section>
  );
};
