'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

export const WelcomeSection: React.FC = () => {
  return (
    <section id="about" className="py-16 sm:py-20 lg:py-24 bg-white overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Left Column: Campus Architecture Image with Badge (Exact Stitch Image Asset) */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden shadow-xl border border-slate-100 group bg-slate-900 h-[340px] sm:h-[400px] lg:h-[440px]">
              {/* Exact Stitch Uploaded Campus Building Photo */}
              <Image
                src="/images/campus-building.jpg"
                alt="Mafed Academy Modern Multi-Story Campus Facility"
                fill
                className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
                sizes="(max-width: 1024px) 100vw, 50vw"
                priority
              />
              {/* Gradient Bottom Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />

              {/* Bottom Left Infrastructure Badge */}
              <div className="absolute bottom-5 left-5 right-5 text-white z-10 space-y-1">
                <span className="block text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.22em] text-[#D99B26]">
                  CAMPUS INFRASTRUCTURE
                </span>
                <h3 className="text-lg sm:text-xl font-serif font-bold text-white tracking-tight">
                  Modern Multi-Story Campus Facility
                </h3>
              </div>
            </div>
          </div>

          {/* Right Column: Welcome Narrative & Institutional Metrics */}
          <div className="lg:col-span-6 space-y-6">
            {/* Eyebrow & Title (Exact Stitch: Mafed Academy) */}
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D99B26]">
                WELCOME TO
              </span>
              <h2 className="mt-2 text-3xl sm:text-4xl lg:text-4xl font-serif font-black text-[#0C3B2E] tracking-tight leading-tight">
                Mafed Academy
              </h2>
            </div>

            {/* Narrative Paragraph (Exact Stitch Copy) */}
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans">
              Mafed Academy is a premier co-educational institution dedicated to developing confident,
              compassionate, and responsible global citizens in Addis Ababa. We blend academic rigor with
              character building and smart digital school administration to prepare students for a successful future.
            </p>

            {/* 4 Key Institutional Metrics Grid (Exact Stitch: MoE, 1:20, 10+, 100%) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-100">
              {/* Stat 1: MoE */}
              <div>
                <span className="block text-2xl sm:text-3xl font-serif font-bold text-[#0C3B2E]">
                  MoE
                </span>
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mt-1">
                  NATIONAL ACCREDITED
                </span>
              </div>

              {/* Stat 2: 1:20 */}
              <div>
                <span className="block text-2xl sm:text-3xl font-serif font-bold text-[#0C3B2E]">
                  1:20
                </span>
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mt-1">
                  TEACHER RATIO
                </span>
              </div>

              {/* Stat 3: 10+ */}
              <div>
                <span className="block text-2xl sm:text-3xl font-serif font-bold text-[#0C3B2E]">
                  10+
                </span>
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mt-1">
                  YEARS OF EXCELLENCE
                </span>
              </div>

              {/* Stat 4: 100% */}
              <div>
                <span className="block text-2xl sm:text-3xl font-serif font-bold text-[#0C3B2E]">
                  100%
                </span>
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-wider block mt-1">
                  COMMITMENT
                </span>
              </div>
            </div>

            {/* Read More Action Button */}
            <div className="pt-2">
              <a
                href="#academics"
                className="inline-flex items-center gap-2 bg-[#0C3B2E] hover:bg-[#165B46] text-white font-bold text-xs uppercase tracking-wider px-6 py-3.5 rounded-md transition-colors shadow-md hover:shadow-lg"
              >
                <span>READ MORE ABOUT US</span>
                <ArrowRight className="w-4 h-4 text-white" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
