'use client';

import React from 'react';
import { Monitor, FlaskConical, BookOpen, Bus, ArrowRight } from 'lucide-react';

export const FacilitiesSection: React.FC = () => {
  const facilities = [
    {
      title: 'Smart Classrooms',
      description: 'Spacious classrooms equipped with interactive smart boards & audio-visual tools.',
      icon: Monitor,
      imageUrl:
        'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=600&q=80',
    },
    {
      title: 'Science Laboratories',
      description: 'Well-equipped physics, chemistry, and biology labs with modern experimental equipment.',
      icon: FlaskConical,
      imageUrl:
        'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=600&q=80',
    },
    {
      title: 'Library',
      description: 'Comprehensive collection of physical books, periodicals, and digital research terminals.',
      icon: BookOpen,
      imageUrl:
        'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=600&q=80',
    },
    {
      title: 'Transport',
      description: 'Safe and reliable bus fleet with real-time GPS tracking and experienced drivers.',
      icon: Bus,
      imageUrl:
        'https://images.unsplash.com/photo-1570125909232-eb263c188f7e?auto=format&fit=crop&w=600&q=80',
    },
  ];

  return (
    <section id="facilities" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mb-14">
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D99B26]">
            Facilities
          </span>
          <h2 className="mt-2 text-3xl sm:text-4xl lg:text-4xl font-serif font-black text-[#0C3B2E] tracking-tight">
            World-Class Infrastructure
          </h2>
        </div>

        {/* 4 Photo Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {facilities.map((facility, index) => {
            const Icon = facility.icon;
            return (
              <div
                key={index}
                className="bg-white rounded-xl overflow-hidden border border-slate-100 shadow-sm hover:shadow-xl transition-all duration-300 group flex flex-col"
              >
                {/* Photo Header */}
                <div className="relative h-48 w-full overflow-hidden">
                  <div
                    className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-105"
                    style={{ backgroundImage: `url('${facility.imageUrl}')` }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />

                  {/* Circular Icon Badge */}
                  <div className="absolute bottom-3 left-4 w-9 h-9 rounded-full bg-[#0C3B2E] text-[#D99B26] flex items-center justify-center shadow-md border border-white/20">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>

                {/* Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-2">
                  <h3 className="text-base font-bold text-slate-900 group-hover:text-[#0C3B2E] transition-colors">
                    {facility.title}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {facility.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Explore Button */}
        <div className="mt-12 text-center">
          <a
            href="#student-life"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-slate-300 text-xs font-bold uppercase tracking-wider text-slate-700 hover:border-[#0C3B2E] hover:text-[#0C3B2E] transition-all bg-white shadow-sm"
          >
            <span>Explore All Facilities</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </section>
  );
};
