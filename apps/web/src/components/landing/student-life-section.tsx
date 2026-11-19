'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';

export const StudentLifeSection: React.FC = () => {
  const galleryPhotos = [
    {
      title: 'Digital Collaboration',
      imageUrl: '/images/gallery-1.jpg',
    },
    {
      title: 'Campus Brotherhood & Sisterhood',
      imageUrl: '/images/gallery-2.jpg',
    },
    {
      title: 'Student Spirit & Activities',
      imageUrl: '/images/gallery-3.jpg',
    },
    {
      title: 'Focused Scholarship',
      imageUrl: '/images/gallery-4.jpg',
    },
    {
      title: 'Modern Campus Architecture',
      imageUrl: '/images/gallery-5.jpg',
    },
  ];

  return (
    <section id="gallery" className="py-20 lg:py-28 bg-[#FDFBF7] border-t border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header with Title Left & View Gallery Button Right */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D99B26]">
              Student Life
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl lg:text-4xl font-serif font-black text-[#0C3B2E] tracking-tight">
              Learning Beyond Classrooms
            </h2>
          </div>

          <a
            href="#contact"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 text-xs font-bold uppercase tracking-wider text-slate-700 hover:border-[#0C3B2E] hover:text-[#0C3B2E] transition-all bg-white shadow-sm shrink-0 self-start sm:self-auto"
          >
            <span>View Gallery</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* 5-Photo Gallery Row (Exact Stitch Uploaded Image Assets) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {galleryPhotos.map((photo, index) => (
            <div
              key={index}
              className="relative h-56 sm:h-64 rounded-xl overflow-hidden shadow-sm group border border-slate-100/60 bg-slate-900"
            >
              <div
                className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-110"
                style={{ backgroundImage: `url('${photo.imageUrl}')` }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
                <span className="text-white text-xs font-semibold drop-shadow-sm">
                  {photo.title}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
