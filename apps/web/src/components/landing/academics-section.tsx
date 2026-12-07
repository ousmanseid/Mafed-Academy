'use client';

import React from 'react';
import Image from 'next/image';
import { BookOpen, GraduationCap, Lightbulb, ShieldCheck } from 'lucide-react';

export const AcademicsSection: React.FC = () => {
  return (
    <section id="academics" className="py-20 lg:py-24 bg-[#FAF9F6] border-y border-slate-100/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-10 lg:mb-12">
          <div className="inline-flex items-center gap-2.5 mb-2">
            <span className="h-0.5 w-7 bg-[#540518]" />
            <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#540518]">
              ACADEMICS
            </span>
          </div>
          <h2 className="mt-1 text-3xl sm:text-4xl lg:text-[40px] font-serif font-bold text-[#0B1843] tracking-tight">
            Explore. Learn. Excel.
          </h2>
        </div>

        {/* 2-Column Academic Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Side: 2x2 Feature Grid */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Card 1: National Curriculum */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-[#D4DCF0] hover:shadow-lg hover:border-[#0B1843]/40 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#F2F4FA] text-[#0B1843] group-hover:bg-[#0B1843] group-hover:text-[#DFB478] transition-colors flex items-center justify-center flex-shrink-0">
                <BookOpen className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-[#0B1843] group-hover:text-[#540518] transition-colors tracking-tight leading-snug">
                  National Curriculum
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed font-normal">
                  Comprehensive curriculum from Primary to Secondary grades designed for holistic academic growth and critical thinking.
                </p>
              </div>
            </div>

            {/* Card 2: Experienced Faculty */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-[#D4DCF0] hover:shadow-lg hover:border-[#0B1843]/40 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#F2F4FA] text-[#0B1843] group-hover:bg-[#0B1843] group-hover:text-[#DFB478] transition-colors flex items-center justify-center flex-shrink-0">
                <GraduationCap className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-[#0B1843] group-hover:text-[#540518] transition-colors tracking-tight leading-snug">
                  Experienced Faculty
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed font-normal">
                  Our educators inspire, mentor, and bring out the best in every child with dedicated personalized attention.
                </p>
              </div>
            </div>

            {/* Card 3: Innovative Learning */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-[#D4DCF0] hover:shadow-lg hover:border-[#0B1843]/40 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#F2F4FA] text-[#0B1843] group-hover:bg-[#0B1843] group-hover:text-[#DFB478] transition-colors flex items-center justify-center flex-shrink-0">
                <Lightbulb className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-[#0B1843] group-hover:text-[#540518] transition-colors tracking-tight leading-snug">
                  Innovative Learning
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed font-normal">
                  Activity-based, experiential, and technology-integrated digital approach promoting curiosity and practical mastery.
                </p>
              </div>
            </div>

            {/* Card 4: Excellence Driven */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-[#D4DCF0] hover:shadow-lg hover:border-[#0B1843]/40 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#F2F4FA] text-[#0B1843] group-hover:bg-[#0B1843] group-hover:text-[#DFB478] transition-colors flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-[#0B1843] group-hover:text-[#540518] transition-colors tracking-tight leading-snug">
                  Excellence Driven
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed font-normal">
                  Strong focus on academics, sports, arts, ethical character, and essential life skills for comprehensive student development.
                </p>
              </div>
            </div>
          </div>

          {/* Right Side: Featured Holistic Growth Card */}
          <div className="lg:col-span-4 flex flex-col rounded-2xl overflow-hidden shadow-lg border border-[#D4DCF0] bg-[#0B1843] h-full justify-between">
            <div className="relative w-full h-56 sm:h-64 lg:h-64 overflow-hidden bg-slate-100 flex-shrink-0">
              <Image
                src="/images/holistic-growth.jpg"
                alt="Student writing in classroom at Mafed Academy"
                fill
                className="object-cover object-center transition-transform duration-700 hover:scale-105"
                sizes="(max-width: 1024px) 100vw, 33vw"
              />
            </div>

            {/* Bottom Crest Navy & Crimson Content Panel */}
            <div className="flex-1 bg-gradient-to-b from-[#0B1843] via-[#0B1843] to-[#540518]/90 p-7 sm:p-8 text-white flex flex-col items-center justify-center text-center space-y-3.5 border-t-4 border-[#540518]">
              <h3 className="text-2xl sm:text-3xl font-serif font-bold text-white tracking-tight">
                Holistic Growth
              </h3>
              <span className="block text-xs font-bold uppercase tracking-[0.25em] text-[#DFB478]">
                MIND • BODY • VALUES
              </span>
              <p className="text-xs sm:text-sm text-[#E4E9F5] leading-relaxed font-normal max-w-xs mx-auto">
                Fostering intellectual vigor alongside moral responsibility to build tomorrow&apos;s leaders.
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-1.5 text-[11px] font-semibold text-slate-200">
                <span className="px-2.5 py-1 rounded bg-white/10 border border-white/20">STEM Rigor</span>
                <span className="px-2.5 py-1 rounded bg-white/10 border border-white/20">Civic Ethics</span>
                <span className="px-2.5 py-1 rounded bg-white/10 border border-white/20">Leadership</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
