'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';

export const StudentLifeSection: React.FC = () => {
  const galleryItems = [
    {
      category: 'GLOBAL GUIDANCE',
      title: 'International University Briefing at Bole Campus',
      description:
        'Senior high scholars participating in foreign university admission seminars and scholarship workshops.',
      imageUrl: '/images/gallery-1.jpg',
    },
    {
      category: 'CAMPUS LIFE',
      title: 'Campus Garden & Extracurricular Gatherings',
      description:
        'Students collaborating outdoors in secondary school uniforms during eco-club and peer-learning sessions.',
      imageUrl: '/images/gallery-2.jpg',
    },
    {
      category: 'FIELD EXPERIENCE',
      title: 'Cultural Field Trips & National Heritage Exploration',
      description:
        'Student excursions celebrating national pride, civics education, and experiential cultural discovery.',
      imageUrl: '/images/gallery-3.jpg',
    },
    {
      category: 'DIGITAL LITERACY & STEM',
      title: 'Digital Literacy & Active Classroom Engagement',
      description:
        'Students actively engaging with energy, joy, and collaborative enthusiasm during interactive technology and media sessions.',
      imageUrl: '/images/gallery-4.jpg',
    },
    {
      category: 'SCHOOL ASSEMBLY & MENTORSHIP',
      title: 'Auditorium Assembly & Mentorship',
      description:
        'Secondary scholars participating in whole-school convocations, academic awards, and leadership development.',
      imageUrl: '/images/gallery-5.jpg',
    },
    {
      category: 'STUDENT COHORT & FELLOWSHIP',
      title: 'Student Cohort & Peer Fellowship',
      description:
        'Secondary scholars building lifelong bonds, camaraderie, and academic mutual support across grade levels in the school courtyard.',
      imageUrl: '/images/gallery-6.jpg',
    },
  ];

  return (
    <section id="gallery" className="py-20 lg:py-24 bg-[#F9FBFA] border-t border-slate-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header with Title Left & View Gallery Button Right */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10 lg:mb-12">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
              STUDENT LIFE
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl lg:text-[40px] font-serif font-black text-[#0B3A2C] tracking-tight">
              Learning Beyond Classrooms
            </h2>
          </div>

          <a
            href="#gallery"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold uppercase tracking-[0.18em] text-slate-700 hover:border-[#0B3A2C] hover:text-[#0B3A2C] hover:shadow-sm transition-all bg-white shadow-sm shrink-0 self-start sm:self-auto"
          >
            <span>View Gallery</span>
            <ArrowRight className="w-4 h-4 stroke-[2.2]" />
          </a>
        </div>

        {/* 6-Card Student Life Grid (Exact Stitch Uploaded Image Assets) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {galleryItems.map((item, index) => (
            <div
              key={index}
              className="bg-white rounded-2xl overflow-hidden border border-slate-100 shadow-sm hover:shadow-md transition-all duration-300 group flex flex-col"
            >
              {/* Photo Container with Category Badge */}
              <div className="relative h-52 sm:h-56 w-full overflow-hidden bg-slate-100 flex-shrink-0">
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                />

                {/* Dark Green Tag Badge on Photo */}
                <div className="absolute bottom-3 left-3 px-3 py-1 rounded-md bg-[#0A4D39]/90 backdrop-blur-sm text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-[#E5A83B] shadow-sm border border-white/10">
                  {item.category}
                </div>
              </div>

              {/* Text Content */}
              <div className="p-6 sm:p-7 flex-1 flex flex-col justify-start space-y-2.5">
                <h3 className="text-lg font-bold text-slate-900 group-hover:text-[#0B3A2C] transition-colors leading-snug tracking-tight">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed font-normal">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
