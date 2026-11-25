'use client';

import React from 'react';
import Image from 'next/image';
import { Monitor, FlaskConical, BookOpen, ArrowLeftRight, ArrowRight } from 'lucide-react';

export const FacilitiesSection: React.FC = () => {
  const facilities = [
    {
      category: 'DIGITAL ACADEMICS',
      title: 'Smart Classrooms',
      description:
        'Digital classrooms with smart boards and audio-visual aids for interactive instruction.',
      icon: Monitor,
      imageUrl: '/images/facility-classrooms.jpg',
    },
    {
      category: 'RESEARCH & STEM',
      title: 'Science Laboratories',
      description:
        'Well-equipped labs to encourage hands-on curiosity, research, and scientific inquiry.',
      icon: FlaskConical,
      imageUrl: '/images/facility-labs.jpg',
    },
    {
      category: 'KNOWLEDGE & MEDIA',
      title: 'Library',
      description:
        'A rich collection of books, references, and digital resources to nurture reading and research.',
      icon: BookOpen,
      imageUrl: '/images/facility-library.jpg',
    },
    {
      category: 'LOGISTICS & SAFETY',
      title: 'Transport',
      description:
        'Safe, reliable, and GPS-enabled student transport routes connecting Addis Ababa zones.',
      icon: ArrowLeftRight,
      imageUrl: '/images/facility-transport.jpg',
    },
  ];

  return (
    <section id="facilities" className="py-20 lg:py-24 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-10 lg:mb-12">
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
            FACILITIES
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl lg:text-[40px] font-serif font-black text-[#0B3A2C] tracking-tight">
            World-Class Infrastructure
          </h2>
        </div>

        {/* 4 Photo Cards Grid (Exact Stitch Uploaded Image Assets) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {facilities.map((facility, index) => {
            const Icon = facility.icon;
            return (
              <div
                key={index}
                className="bg-white rounded-3xl overflow-hidden border border-slate-100 shadow-sm hover:shadow-xl hover:border-emerald-900/20 hover:-translate-y-1 transition-all duration-300 group flex flex-col"
              >
                {/* Photo Header with Overlapping Badge */}
                <div className="relative h-48 sm:h-52 w-full overflow-hidden bg-slate-100 flex-shrink-0">
                  <Image
                    src={facility.imageUrl}
                    alt={facility.title}
                    fill
                    className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />

                  {/* Dark Green Rounded Square Badge (Exact Stitch Reference) */}
                  <div className="absolute -bottom-5 left-5 w-11 h-11 rounded-2xl bg-[#0A4D39] group-hover:bg-[#0B3A2C] text-white flex items-center justify-center shadow-lg z-10 border-2 border-white transition-colors">
                    <Icon className="w-5 h-5 stroke-[2.2]" />
                  </div>
                </div>

                {/* Content */}
                <div className="pt-8 px-6 pb-6 flex-1 flex flex-col justify-start space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#D48B38]">
                    {facility.category}
                  </span>
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 group-hover:text-[#0B3A2C] transition-colors leading-snug tracking-tight">
                    {facility.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 leading-relaxed font-normal">
                    {facility.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Explore Button */}
        <div className="mt-12 lg:mt-14 flex justify-center">
          <a
            href="#facilities"
            className="inline-flex items-center gap-2.5 px-7 py-3 rounded-xl border border-slate-200 bg-white text-xs font-bold uppercase tracking-[0.18em] text-slate-700 hover:border-[#0B3A2C] hover:text-[#0B3A2C] hover:shadow-sm transition-all"
          >
            <span>View All Facilities</span>
            <ArrowRight className="w-4 h-4 stroke-[2.2]" />
          </a>
        </div>
      </div>
    </section>
  );
};
