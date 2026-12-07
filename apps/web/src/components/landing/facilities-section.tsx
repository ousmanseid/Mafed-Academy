'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Monitor, FlaskConical, BookOpen, ArrowLeftRight, ArrowRight } from 'lucide-react';

export const FacilitiesSection: React.FC = () => {
  const facilities = [
    {
      category: 'DIGITAL ACADEMICS',
      title: 'Smart Classrooms',
      description:
        'Digital classrooms with interactive boards and audio-visual learning aids designed for engaged daily instruction.',
      icon: Monitor,
      imageUrl: '/images/facility-classrooms.jpg',
    },
    {
      category: 'RESEARCH & STEM',
      title: 'Science Laboratories',
      description:
        'Dedicated Biology, Chemistry, and Physics laboratories supporting hands-on experimentation and scientific inquiry.',
      icon: FlaskConical,
      imageUrl: '/images/facility-labs.jpg',
    },
    {
      category: 'KNOWLEDGE & MEDIA',
      title: 'Library',
      description:
        'Curated print volumes, quiet study seating, and digital reference resources that build lifelong reading habits.',
      icon: BookOpen,
      imageUrl: '/images/facility-library.jpg',
    },
    {
      category: 'LOGISTICS & SAFETY',
      title: 'Transport',
      description:
        'Monitored student transport corridors connecting neighborhoods across Addis Ababa safely to our campus.',
      icon: ArrowLeftRight,
      imageUrl: '/images/facility-transport.jpg',
    },
  ];

  return (
    <section id="facilities" className="py-20 lg:py-24 bg-white border-b border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-10 lg:mb-12">
          <div className="inline-flex items-center gap-2.5 mb-2">
            <span className="h-0.5 w-7 bg-[#540518]" />
            <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#540518]">
              FACILITIES
            </span>
          </div>
          <h2 className="mt-1 text-3xl sm:text-4xl lg:text-[40px] font-serif font-bold text-[#0B1843] tracking-tight">
            World-Class Infrastructure
          </h2>
        </div>

        {/* 4 Clean Responsive Facility Cards (Unobstructed Photo + Aligned Icon Meta Header) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {facilities.map((facility) => {
            const Icon = facility.icon;
            return (
              <div
                key={facility.title}
                className="bg-white rounded-2xl overflow-hidden border border-[#D4DCF0] shadow-sm hover:shadow-xl hover:border-[#0B1843] hover:-translate-y-1 transition-all duration-300 group flex flex-col"
              >
                {/* Clean Unobstructed Photograph Container */}
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3F5F9] border-b border-[#D4DCF0] flex-shrink-0">
                  <Image
                    src={facility.imageUrl}
                    alt={facility.title}
                    fill
                    className="object-cover object-center group-hover:scale-105 transition-transform duration-500"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />
                </div>

                {/* Aligned Icon + Editorial Content Body */}
                <div className="p-6 flex-1 flex flex-col justify-start space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#0B1843] text-[#DFB478] group-hover:bg-[#540518] group-hover:text-white flex items-center justify-center shrink-0 shadow-xs transition-colors">
                      <Icon className="w-5 h-5 stroke-[2]" />
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#540518] leading-tight">
                      {facility.category}
                    </span>
                  </div>

                  <h3 className="text-lg sm:text-xl font-bold text-[#0B1843] transition-colors leading-snug tracking-tight">
                    {facility.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-normal">
                    {facility.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Campus Tour Callout */}
        <div className="mt-12 lg:mt-14 flex justify-center">
          <Link
            href="/contact"
            className="inline-flex items-center gap-2.5 px-7 py-3 rounded-lg border border-[#D4DCF0] bg-white text-xs font-bold uppercase tracking-[0.16em] text-[#0B1843] hover:bg-[#0B1843] hover:text-white hover:border-[#0B1843] shadow-xs transition-colors"
          >
            <span>Arrange a Campus Visit</span>
            <ArrowRight className="w-4 h-4 stroke-[2.2]" />
          </Link>
        </div>
      </div>
    </section>
  );
};
