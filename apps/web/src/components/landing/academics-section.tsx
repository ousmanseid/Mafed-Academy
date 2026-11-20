'use client';

import React from 'react';
import Image from 'next/image';
import { BookOpen, GraduationCap, Lightbulb, ShieldCheck } from 'lucide-react';

export const AcademicsSection: React.FC = () => {
  return (
    <section id="academics" className="py-20 lg:py-24 bg-[#F9FBFA] border-y border-slate-100/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-10 lg:mb-12">
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
            ACADEMICS
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl lg:text-[40px] font-serif font-black text-[#0B3A2C] tracking-tight">
            Explore. Learn. Excel.
          </h2>
        </div>

        {/* 2-Column Academic Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Side: 2x2 Feature Grid */}
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Card 1: National Curriculum */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-slate-100 hover:shadow-lg hover:border-emerald-200/80 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#E8F8F0] text-[#0A5C36] group-hover:bg-[#0B3A2C] group-hover:text-white transition-colors flex items-center justify-center flex-shrink-0">
                <BookOpen className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 group-hover:text-[#0B3A2C] transition-colors tracking-tight leading-snug">
                  National Curriculum
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed font-normal">
                  Comprehensive curriculum from Primary to Secondary grades designed for holistic academic growth and critical thinking.
                </p>
              </div>
            </div>

            {/* Card 2: Experienced Faculty */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-slate-100 hover:shadow-lg hover:border-emerald-200/80 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#E8F8F0] text-[#0A5C36] group-hover:bg-[#0B3A2C] group-hover:text-white transition-colors flex items-center justify-center flex-shrink-0">
                <GraduationCap className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 group-hover:text-[#0B3A2C] transition-colors tracking-tight leading-snug">
                  Experienced Faculty
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed font-normal">
                  Our educators inspire, mentor, and bring out the best in every child with dedicated personalized attention.
                </p>
              </div>
            </div>

            {/* Card 3: Innovative Learning */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-slate-100 hover:shadow-lg hover:border-emerald-200/80 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#E8F8F0] text-[#0A5C36] group-hover:bg-[#0B3A2C] group-hover:text-white transition-colors flex items-center justify-center flex-shrink-0">
                <Lightbulb className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 group-hover:text-[#0B3A2C] transition-colors tracking-tight leading-snug">
                  Innovative Learning
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed font-normal">
                  Activity-based, experiential, and technology-integrated digital approach promoting curiosity and practical mastery.
                </p>
              </div>
            </div>

            {/* Card 4: Excellence Driven */}
            <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-sm border border-slate-100 hover:shadow-lg hover:border-emerald-200/80 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-start space-y-4 group">
              <div className="w-12 h-12 rounded-xl bg-[#E8F8F0] text-[#0A5C36] group-hover:bg-[#0B3A2C] group-hover:text-white transition-colors flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 group-hover:text-[#0B3A2C] transition-colors tracking-tight leading-snug">
                  Excellence Driven
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed font-normal">
                  Strong focus on academics, sports, arts, ethical character, and essential life skills for comprehensive student development.
                </p>
              </div>
            </div>
          </div>

          {/* Right Side: Featured Holistic Growth Card (Exact Stitch Uploaded Image) */}
          <div className="lg:col-span-4 flex flex-col rounded-3xl overflow-hidden shadow-md border border-slate-100 bg-[#094E3C] h-full justify-between">
            {/* Top Photo: Exact Student writing photo from Stitch */}
            <div className="relative w-full h-56 sm:h-64 lg:h-64 overflow-hidden bg-slate-100 flex-shrink-0">
              <Image
                src="/images/holistic-growth.jpg"
                alt="Student writing in classroom at Mafed Academy"
                fill
                className="object-cover object-center transition-transform duration-700 hover:scale-105"
                sizes="(max-width: 1024px) 100vw, 33vw"
              />
            </div>

            {/* Bottom Forest Green Content Panel (Exact centered typography from Stitch reference) */}
            <div className="flex-1 bg-gradient-to-b from-[#094E3C] to-[#063326] p-7 sm:p-8 text-white flex flex-col items-center justify-center text-center space-y-3.5">
              <h3 className="text-2xl sm:text-3xl font-serif font-bold text-white tracking-tight">
                Holistic Growth
              </h3>
              <span className="block text-xs font-bold uppercase tracking-[0.25em] text-[#E5A83B]">
                MIND • BODY • VALUES
              </span>
              <p className="text-xs sm:text-sm text-[#D2E6DC] leading-relaxed font-normal max-w-xs mx-auto">
                Fostering intellectual vigor alongside moral responsibility to build tomorrow&apos;s leaders.
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-1.5 text-[11px] font-semibold text-emerald-100">
                <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">STEM Rigor</span>
                <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">Civic Ethics</span>
                <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15">Leadership</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
