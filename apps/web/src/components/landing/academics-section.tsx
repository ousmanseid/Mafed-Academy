'use client';

import React from 'react';
import { BookOpen, GraduationCap, Sparkles, Award } from 'lucide-react';

export const AcademicsSection: React.FC = () => {
  return (
    <section id="academics" className="py-20 lg:py-28 bg-[#FDFBF7] border-y border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-14">
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D99B26]">
            Academics
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl lg:text-4xl font-serif font-black text-[#0C3B2E] tracking-tight">
            Explore. Learn. Excel.
          </h2>
        </div>

        {/* 2-Column Academic Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Side: 2x2 Feature Grid */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Card 1: National Curriculum */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100/80 hover:shadow-md transition-shadow space-y-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 leading-snug">
                National Curriculum
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Comprehensive national curriculum aligned with Ministry of Education standards for
                rigorous academic preparation in Natural and Social Sciences.
              </p>
            </div>

            {/* Card 2: Experienced Faculty */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100/80 hover:shadow-md transition-shadow space-y-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 leading-snug">
                Experienced Faculty
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Proud educators with advanced degrees and deep subject mastery dedicated to every
                student&apos;s personal academic journey.
              </p>
            </div>

            {/* Card 3: Innovative Learning */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100/80 hover:shadow-md transition-shadow space-y-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 leading-snug">
                Innovative Learning
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Activity-based experiential and technology-integrated learning approaches to inspire
                lifelong critical thinking and problem-solving.
              </p>
            </div>

            {/* Card 4: Excellence Driven */}
            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100/80 hover:shadow-md transition-shadow space-y-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Award className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900 leading-snug">
                Excellence Driven
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Proven track record of high national exam pass rates, scholastic leadership, and
                competitive university entrance success year after year.
              </p>
            </div>
          </div>

          {/* Right Side: Featured Holistic Growth Card (Exact Stitch Uploaded Image) */}
          <div className="lg:col-span-5 flex flex-col rounded-2xl overflow-hidden shadow-xl border border-slate-100 group bg-[#0C3B2E]">
            {/* Top Photo: Student reading from uploaded design */}
            <div
              className="h-60 sm:h-72 w-full bg-cover bg-center transition-transform duration-700 group-hover:scale-105"
              style={{
                backgroundImage: `url('/images/holistic-growth.jpg')`,
              }}
            />

            {/* Bottom Forest Green Content Panel */}
            <div className="flex-1 bg-[#0C3B2E] p-7 sm:p-8 text-white flex flex-col justify-between space-y-4">
              <div>
                <h3 className="text-2xl font-serif font-bold text-white tracking-tight">
                  Holistic Growth
                </h3>
                <span className="block mt-1 text-[11px] font-bold uppercase tracking-[0.25em] text-[#D99B26]">
                  Mind • Body • Values
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-normal">
                Nurturing balanced individuals through extensive arts, athletics, ethical leadership,
                and meaningful community service in Addis Ababa.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
